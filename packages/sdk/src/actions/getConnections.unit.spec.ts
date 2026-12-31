import { findDefaultToken } from '@lifi/data-types'
import type { ConnectionsRequest } from '@lifi/types'
import { ChainId, CoinKey } from '@lifi/types'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import * as request from '../utils/request.js'
import { client, setupTestServer } from './actions.unit.handlers.js'
import { getConnections } from './getConnections.js'

const mockedFetch = vi.spyOn(request, 'request')

describe('getConnections', () => {
  const server = setupTestServer()

  it('returns empty array in response', async () => {
    server.use(
      http.get(`${client.config.apiUrl}/connections`, async () =>
        HttpResponse.json({ connections: [] })
      )
    )

    const connectionRequest: ConnectionsRequest = {
      fromChain: ChainId.BSC,
      toChain: ChainId.OPT,
      fromToken: findDefaultToken(CoinKey.USDC, ChainId.BSC).address,
      toToken: findDefaultToken(CoinKey.USDC, ChainId.OPT).address,
      allowBridges: ['connext', 'uniswap', 'polygon'],
      allowExchanges: ['1inch', 'ParaSwap', 'SushiSwap'],
      denyBridges: ['Hop', 'Multichain'],
      preferBridges: ['Hyphen', 'Across'],
      denyExchanges: ['UbeSwap', 'BeamSwap'],
      preferExchanges: ['Evmoswap', 'Diffusion'],
    }

    const generatedURL =
      'https://li.quest/v1/connections?fromChain=56&fromToken=0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d&toChain=10&toToken=0x0b2c639c533813f4aa9d7837caf62653d097ff85&allowBridges=connext&allowBridges=uniswap&allowBridges=polygon&denyBridges=Hop&denyBridges=Multichain&preferBridges=Hyphen&preferBridges=Across&allowExchanges=1inch&allowExchanges=ParaSwap&allowExchanges=SushiSwap&denyExchanges=UbeSwap&denyExchanges=BeamSwap&preferExchanges=Evmoswap&preferExchanges=Diffusion'

    await expect(getConnections(client, connectionRequest)).resolves.toEqual({
      connections: [],
    })

    expect((mockedFetch.mock.calls[0][1] as URL).href).toEqual(generatedURL)
    expect(mockedFetch).toHaveBeenCalledOnce()
  })

  it('includes chain and routing filters in the query string', async () => {
    server.use(
      http.get(`${client.config.apiUrl}/connections`, async () =>
        HttpResponse.json({ connections: [] })
      )
    )

    const connectionRequest: ConnectionsRequest = {
      fromChain: ChainId.ETH,
      toChain: ChainId.SOL,
      chainTypes: ['EVM'] as ConnectionsRequest['chainTypes'],
      allowSwitchChain: false,
      allowDestinationCall: false,
      allowProtocols: ['uniswap'],
    }

    await getConnections(client, connectionRequest)

    const href = (
      mockedFetch.mock.calls[mockedFetch.mock.calls.length - 1][1] as URL
    ).href
    expect(href).toContain('chainTypes=EVM')
    expect(href).toContain('allowSwitchChain=false')
    expect(href).toContain('allowDestinationCall=false')
    expect(href).toContain('allowProtocols=uniswap')
  })
})
