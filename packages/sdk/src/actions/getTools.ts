import type { RequestOptions, ToolsRequest, ToolsResponse } from '@lifi/types'
import type { SDKClient } from '../types/core.js'
import { request } from '../utils/request.js'

/**
 * Get the available tools to bridge and swap tokens.
 * @param client - The SDK client
 * @param params - The configuration of the requested tools
 * @param options - Request options
 * @returns The tools that are available on the requested chains
 */
export const getTools = async (
  client: SDKClient,
  params?: ToolsRequest,
  options?: RequestOptions
): Promise<ToolsResponse> => {
  const queryParams: Record<string, string> = {}
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        queryParams[key] = String(value)
      }
    }
  }
  return await request<ToolsResponse>(
    client.config,
    `${client.config.apiUrl}/tools?${new URLSearchParams(queryParams)}`,
    {
      signal: options?.signal,
    }
  )
}
