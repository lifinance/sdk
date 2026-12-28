import type { SDKClient, Token, TokenAmount } from '@lifi/sdk'
import type { Address, Client } from 'viem'
import {
  getBalance,
  getBlockNumber,
  multicall,
  readContract,
} from 'viem/actions'
import { getPublicClient } from '../client/publicClient.js'
import { balanceOfAbi, getEthBalanceAbi } from '../utils/abi.js'
import { isZeroAddress } from '../utils/isZeroAddress.js'
import { getMulticallAddress } from './getMulticallAddress.js'

// Shorter than viem's 10 s, so the fallback reaches the next RPC URL within
// the balance check's budget. Writes and gas estimates keep the default.
const BALANCE_READ_TIMEOUT = 5_000

export const getEthereumBalance = async (
  client: SDKClient,
  walletAddress: Address,
  tokens: Token[]
): Promise<TokenAmount[]> => {
  if (tokens.length === 0) {
    return []
  }
  const { chainId } = tokens[0]
  for (const token of tokens) {
    if (token.chainId !== chainId) {
      console.warn('Requested tokens have to be on the same chain.')
    }
  }

  const multicallAddress = await getMulticallAddress(client, chainId)

  const viemClient = await getPublicClient(client, chainId, {
    timeout: BALANCE_READ_TIMEOUT,
  })
  if (multicallAddress && tokens.length > 1) {
    return getEVMBalanceMulticall(
      viemClient,
      tokens,
      walletAddress,
      multicallAddress
    )
  }
  return getEthereumBalanceDefault(viemClient, tokens, walletAddress)
}

const getEVMBalanceMulticall = async (
  client: Client,
  tokens: Token[],
  walletAddress: string,
  multicallAddress: string
): Promise<TokenAmount[]> => {
  const contracts = tokens.map((token) => {
    if (isZeroAddress(token.address)) {
      return {
        address: multicallAddress as Address,
        abi: getEthBalanceAbi,
        functionName: 'getEthBalance',
        args: [walletAddress],
      }
    }
    return {
      address: token.address as Address,
      abi: balanceOfAbi,
      functionName: 'balanceOf',
      args: [walletAddress],
    }
  })

  const [blockNumber, results] = await Promise.all([
    getBlockNumber(client),
    multicall(client, {
      contracts,
      multicallAddress: multicallAddress as Address,
    }),
  ])

  if (!results.length) {
    return []
  }

  return tokens.map((token, i: number) => {
    const result = results[i]
    if (result.status !== 'success') {
      // RPC sub-call failed — leave amount undefined so callers can
      // distinguish an unknown balance from a known zero.
      return {
        ...token,
        blockNumber,
      }
    }
    return {
      ...token,
      amount: result.result as bigint,
      blockNumber,
    }
  })
}

const getEthereumBalanceDefault = async (
  client: Client,
  tokens: Token[],
  walletAddress: Address
): Promise<TokenAmount[]> => {
  const queue: Promise<bigint>[] = tokens.map((token) => {
    if (isZeroAddress(token.address)) {
      return getBalance(client, {
        address: walletAddress as Address,
      })
    }
    return readContract(client, {
      address: token.address as Address,
      abi: balanceOfAbi,
      functionName: 'balanceOf',
      args: [walletAddress],
    }) as Promise<bigint>
  })

  const [blockNumber, results] = await Promise.all([
    getBlockNumber(client),
    Promise.allSettled(queue),
  ])

  const tokenAmounts: TokenAmount[] = tokens.map((token, index) => {
    const result = results[index]
    if (result.status === 'rejected') {
      return {
        ...token,
        blockNumber,
      }
    }
    return {
      ...token,
      amount: result.value,
      blockNumber,
    }
  })
  return tokenAmounts
}
