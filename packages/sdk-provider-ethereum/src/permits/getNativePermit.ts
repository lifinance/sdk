import type { SDKClient } from '@lifi/sdk'
import type { Address, Client, Hex, TypedDataDomain } from 'viem'
import {
  encodeAbiParameters,
  keccak256,
  pad,
  parseAbiParameters,
  toBytes,
  toHex,
} from 'viem'
import { multicall, readContract } from 'viem/actions'
import { getMulticallAddress } from '../actions/getMulticallAddress.js'
import { eip2612Abi } from '../utils/abi.js'
import { getActionWithFallback } from '../utils/getActionWithFallback.js'
import { canAccountUseNativePermits } from './canAccountUseNativePermits.js'
import {
  DAI_LIKE_PERMIT_TYPEHASH,
  eip2612Types,
  EIP712_DOMAIN_TYPEHASH,
  EIP712_DOMAIN_TYPEHASH_WITH_SALT,
  EIP712_DOMAIN_TYPEHASH_WITHOUT_VERSION,
} from './constants.js'
import type { NativePermitData } from './types.js'

type GetNativePermitParams = {
  client: SDKClient
  viemClient: Client
  chainId: number
  tokenAddress: Address
  spenderAddress: Address
  amount: bigint
  /**
   * The address that will sign the permit. Passed explicitly rather than read
   * off `viemClient.account`, which is absent whenever a caller falls back to a
   * public client (`checkPermitSupport` does) — that used to throw here.
   */
  ownerAddress: Address
}

function makeDomainSeparator({
  name,
  version,
  chainId,
  verifyingContract,
  withSalt = false,
}: {
  name: string
  version: string
  chainId: number
  verifyingContract: Address
  withSalt?: boolean
}): Hex {
  const nameHash = keccak256(toBytes(name))
  const versionHash = keccak256(toBytes(version))

  const encoded = withSalt
    ? encodeAbiParameters(
        parseAbiParameters('bytes32, bytes32, bytes32, address, bytes32'),
        [
          EIP712_DOMAIN_TYPEHASH_WITH_SALT,
          nameHash,
          versionHash,
          verifyingContract,
          pad(toHex(chainId), { size: 32 }),
        ]
      )
    : encodeAbiParameters(
        parseAbiParameters('bytes32, bytes32, bytes32, uint256, address'),
        [
          EIP712_DOMAIN_TYPEHASH,
          nameHash,
          versionHash,
          BigInt(chainId),
          verifyingContract,
        ]
      )

  return keccak256(encoded)
}

function makeVersionlessDomainSeparator({
  name,
  chainId,
  verifyingContract,
}: {
  name: string
  chainId: number
  verifyingContract: Address
}): Hex {
  return keccak256(
    encodeAbiParameters(
      parseAbiParameters('bytes32, bytes32, uint256, address'),
      [
        EIP712_DOMAIN_TYPEHASH_WITHOUT_VERSION,
        keccak256(toBytes(name)),
        BigInt(chainId),
        verifyingContract,
      ]
    )
  )
}

export function validateDomainSeparator({
  name,
  version,
  chainId,
  verifyingContract,
  domainSeparator,
}: {
  name: string
  version: string
  chainId: number
  verifyingContract: Address
  domainSeparator: Hex
}): { isValid: boolean; domain: TypedDataDomain } {
  if (!name || !domainSeparator) {
    return {
      isValid: false,
      domain: {},
    }
  }

  const target = domainSeparator.toLowerCase()

  for (const withSalt of [false, true]) {
    const computedDS = makeDomainSeparator({
      name,
      version,
      chainId,
      verifyingContract,
      withSalt,
    })
    if (target === computedDS.toLowerCase()) {
      return {
        isValid: true,
        domain: withSalt
          ? {
              name,
              version,
              verifyingContract,
              salt: pad(toHex(chainId), { size: 32 }),
            }
          : {
              name,
              version,
              chainId,
              verifyingContract,
            },
      }
    }
  }

  const versionlessDS = makeVersionlessDomainSeparator({
    name,
    chainId,
    verifyingContract,
  })
  if (target === versionlessDS.toLowerCase()) {
    return {
      isValid: true,
      domain: {
        name,
        chainId,
        verifyingContract,
      },
    }
  }

  return {
    isValid: false,
    domain: {},
  }
}

type MulticallRead<T> = {
  status: 'success' | 'failure'
  result?: T
}

const nonceFromMulticall = (
  permitNoncesResult: MulticallRead<bigint> | undefined,
  noncesResult: MulticallRead<bigint> | undefined
): bigint | undefined => {
  if (
    permitNoncesResult?.status === 'success' &&
    permitNoncesResult.result !== undefined
  ) {
    return permitNoncesResult.result
  }
  if (noncesResult?.status === 'success' && noncesResult.result !== undefined) {
    return noncesResult.result
  }
  return undefined
}

const nonceFromSettled = (
  permitNoncesResult: PromiseSettledResult<unknown>,
  noncesResult: PromiseSettledResult<unknown>
): bigint | undefined => {
  if (permitNoncesResult.status === 'fulfilled') {
    return permitNoncesResult.value as bigint
  }
  if (noncesResult.status === 'fulfilled') {
    return noncesResult.value as bigint
  }
  return undefined
}

const buildEIP5267Domain = (
  fields: Hex,
  name: string,
  version: string,
  tokenChainId: bigint,
  verifyingContract: Address,
  salt: Hex,
  chainId: number,
  tokenAddress: Address
): TypedDataDomain | undefined => {
  const fieldsMask = Number(fields)
  const hasName = (fieldsMask & 0x01) !== 0
  const hasVersion = (fieldsMask & 0x02) !== 0
  const hasChainId = (fieldsMask & 0x04) !== 0
  const hasVerifyingContract = (fieldsMask & 0x08) !== 0
  const hasSalt = (fieldsMask & 0x10) !== 0

  // Require a chain binding, so a permit can't be replayed on another chain
  if (
    !hasName ||
    !hasVerifyingContract ||
    (!hasChainId && !hasSalt) ||
    (hasChainId && Number(tokenChainId) !== chainId) ||
    verifyingContract.toLowerCase() !== tokenAddress.toLowerCase()
  ) {
    return undefined
  }

  const domain: TypedDataDomain = { name, verifyingContract: tokenAddress }
  if (hasVersion) {
    domain.version = version
  }
  if (hasChainId) {
    domain.chainId = chainId
  }
  if (hasSalt) {
    domain.salt = salt
  }
  return domain
}

/**
 * Attempts to retrieve contract data using EIP-5267 eip712Domain() function
 * @link https://eips.ethereum.org/EIPS/eip-5267
 * @param client - The SDK client
 * @param viemClient - The Viem client instance
 * @param chainId - The chain ID
 * @param tokenAddress - The token contract address
 * @returns Contract data if EIP-5267 is supported, undefined otherwise
 */
const getEIP712DomainData = async (
  client: SDKClient,
  viemClient: Client,
  chainId: number,
  tokenAddress: Address,
  ownerAddress: Address
) => {
  try {
    const multicallAddress = await getMulticallAddress(client, chainId)

    const contractCalls = [
      {
        address: tokenAddress,
        abi: eip2612Abi,
        functionName: 'eip712Domain',
      },
      {
        address: tokenAddress,
        abi: eip2612Abi,
        functionName: 'permitNonces',
        args: [ownerAddress],
      },
      {
        address: tokenAddress,
        abi: eip2612Abi,
        functionName: 'nonces',
        args: [ownerAddress],
      },
    ] as const

    if (multicallAddress) {
      try {
        const [eip712DomainResult, permitNoncesResult, noncesResult] =
          await getActionWithFallback(
            client,
            viemClient,
            multicall,
            'multicall',
            {
              contracts: contractCalls,
              multicallAddress,
            },
            chainId
          )

        const nonce = nonceFromMulticall(
          permitNoncesResult as MulticallRead<bigint>,
          noncesResult as MulticallRead<bigint>
        )
        if (
          eip712DomainResult.status !== 'success' ||
          !eip712DomainResult.result ||
          nonce === undefined
        ) {
          // Fall back to individual calls if multicall fails
          throw new Error('EIP-5267 multicall failed')
        }

        const [fields, name, version, tokenChainId, verifyingContract, salt] =
          eip712DomainResult.result as [
            Hex,
            string,
            string,
            bigint,
            Address,
            Hex,
            bigint[],
          ]

        const domain = buildEIP5267Domain(
          fields,
          name,
          version,
          tokenChainId,
          verifyingContract,
          salt,
          chainId,
          tokenAddress
        )
        if (!domain) {
          return undefined
        }

        return {
          name,
          version,
          domain,
          permitTypehash: undefined, // EIP-5267 doesn't provide permit typehash directly
          nonce,
        }
      } catch {
        // Fall through to individual calls
      }
    }

    // Fallback to individual contract calls
    const [eip712DomainResult, permitNoncesResult, noncesResult] =
      (await Promise.allSettled(
        contractCalls.map((call) =>
          getActionWithFallback(
            client,
            viemClient,
            readContract,
            'readContract',
            call,
            chainId
          )
        )
      )) as [
        PromiseSettledResult<
          [Hex, string, string, bigint, Address, Hex, bigint[]]
        >,
        PromiseSettledResult<bigint>,
        PromiseSettledResult<bigint>,
      ]

    const nonce = nonceFromSettled(permitNoncesResult, noncesResult)
    if (eip712DomainResult.status !== 'fulfilled' || nonce === undefined) {
      return undefined
    }

    const [fields, name, version, tokenChainId, verifyingContract, salt] =
      eip712DomainResult.value

    const domain = buildEIP5267Domain(
      fields,
      name,
      version,
      tokenChainId,
      verifyingContract,
      salt,
      chainId,
      tokenAddress
    )
    if (!domain) {
      return undefined
    }

    return {
      name,
      version,
      domain,
      permitTypehash: undefined, // EIP-5267 doesn't provide permit typehash directly
      nonce,
    }
  } catch {
    return undefined
  }
}

const getContractData = async (
  client: SDKClient,
  viemClient: Client,
  chainId: number,
  tokenAddress: Address,
  ownerAddress: Address
) => {
  try {
    // First try EIP-5267 approach - returns domain object directly
    const eip5267Data = await getEIP712DomainData(
      client,
      viemClient,
      chainId,
      tokenAddress,
      ownerAddress
    )
    if (eip5267Data) {
      return eip5267Data
    }

    // Fallback to legacy approach - validates and returns domain object
    const multicallAddress = await getMulticallAddress(client, chainId)

    const contractCalls = [
      {
        address: tokenAddress,
        abi: eip2612Abi,
        functionName: 'name',
      },
      {
        address: tokenAddress,
        abi: eip2612Abi,
        functionName: 'DOMAIN_SEPARATOR',
      },
      {
        address: tokenAddress,
        abi: eip2612Abi,
        functionName: 'PERMIT_TYPEHASH',
      },
      {
        address: tokenAddress,
        abi: eip2612Abi,
        functionName: 'permitNonces',
        args: [ownerAddress],
      },
      {
        address: tokenAddress,
        abi: eip2612Abi,
        functionName: 'nonces',
        args: [ownerAddress],
      },
      {
        address: tokenAddress,
        abi: eip2612Abi,
        functionName: 'version',
      },
    ] as const

    if (multicallAddress) {
      try {
        const [
          nameResult,
          domainSeparatorResult,
          permitTypehashResult,
          permitNoncesResult,
          noncesResult,
          versionResult,
        ] = await getActionWithFallback(
          client,
          viemClient,
          multicall,
          'multicall',
          {
            contracts: contractCalls,
            multicallAddress,
          },
          chainId
        )

        const nonce = nonceFromMulticall(
          permitNoncesResult as MulticallRead<bigint>,
          noncesResult as MulticallRead<bigint>
        )
        if (
          nameResult.status !== 'success' ||
          domainSeparatorResult.status !== 'success' ||
          !nameResult.result ||
          !domainSeparatorResult.result ||
          nonce === undefined
        ) {
          // Fall back to individual calls if multicall fails
          throw new Error('Multicall failed')
        }

        // Validate domain separator and create domain object
        const { isValid, domain } = validateDomainSeparator({
          name: nameResult.result as string,
          version: (versionResult.result ?? '1') as string,
          chainId,
          verifyingContract: tokenAddress,
          domainSeparator: domainSeparatorResult.result as Hex,
        })

        if (!isValid) {
          return undefined
        }

        return {
          name: nameResult.result as string,
          domain,
          permitTypehash: permitTypehashResult.result as Hex,
          nonce,
          version: (versionResult.result ?? '1') as string,
        }
      } catch {
        // Fall through to individual calls
      }
    }

    const [
      nameResult,
      domainSeparatorResult,
      permitTypehashResult,
      permitNoncesResult,
      noncesResult,
      versionResult,
    ] = (await Promise.allSettled(
      contractCalls.map((call) =>
        getActionWithFallback(
          client,
          viemClient,
          readContract,
          'readContract',
          call,
          chainId
        )
      )
    )) as [
      PromiseSettledResult<string>,
      PromiseSettledResult<Hex>,
      PromiseSettledResult<Hex>,
      PromiseSettledResult<bigint>,
      PromiseSettledResult<bigint>,
      PromiseSettledResult<string>,
    ]

    const nonce = nonceFromSettled(permitNoncesResult, noncesResult)
    if (
      nameResult.status !== 'fulfilled' ||
      domainSeparatorResult.status !== 'fulfilled' ||
      nonce === undefined
    ) {
      return undefined
    }

    const name = nameResult.value
    const version =
      versionResult.status === 'fulfilled' ? versionResult.value : '1'

    // Validate domain separator and create domain object
    const { isValid, domain } = validateDomainSeparator({
      name,
      version,
      chainId,
      verifyingContract: tokenAddress,
      domainSeparator: domainSeparatorResult.value,
    })

    if (!isValid) {
      return undefined
    }

    return {
      name,
      domain,
      permitTypehash:
        permitTypehashResult.status === 'fulfilled'
          ? permitTypehashResult.value
          : undefined,
      nonce,
      version,
    }
  } catch {
    return undefined
  }
}

/**
 * Retrieves native permit data (EIP-2612) for a token on a specific chain
 * @link https://eips.ethereum.org/EIPS/eip-2612
   @param client - The SDK client
 * @param viemClient - The Viem client instance
 * @param chain - The extended chain object containing chain details
 * @param tokenAddress - The address of the token to check for permit support
 * @returns {Promise<NativePermitData>} Object containing permit data including name, version, nonce and support status
 */
export const getNativePermit = async (
  viemClient: Client,
  {
    client,
    chainId,
    tokenAddress,
    spenderAddress,
    amount,
    ownerAddress,
  }: GetNativePermitParams
): Promise<NativePermitData | undefined> => {
  // Check that the account can produce a signature the token will accept
  const canUsePermits = await canAccountUseNativePermits(client, {
    chainId,
    address: ownerAddress,
    tokenAddress,
  })
  if (!canUsePermits) {
    return undefined
  }

  const contractData = await getContractData(
    client,
    viemClient,
    chainId,
    tokenAddress,
    ownerAddress
  )
  if (!contractData) {
    return undefined
  }

  // We don't support DAI-like permits yet (e.g. DAI on Ethereum)
  // https://eips.ethereum.org/EIPS/eip-2612#backwards-compatibility
  if (contractData.permitTypehash === DAI_LIKE_PERMIT_TYPEHASH) {
    return undefined
  }

  const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60).toString() // 30 minutes

  const message = {
    owner: ownerAddress,
    spender: spenderAddress,
    value: amount.toString(),
    nonce: contractData.nonce!.toString(),
    deadline,
  }

  return {
    primaryType: 'Permit',
    domain: contractData.domain,
    types: eip2612Types,
    message,
  }
}
