import { NextResponse, type NextRequest } from 'next/server'

// CORS: aplicația web și panoul sunt pe alte domenii.
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }

export function middleware(req: NextRequest) {
  if (req.method === 'OPTIONS') return new NextResponse(null, { status: 204, headers: H })
  const res = NextResponse.next()
  for (const [k, v] of Object.entries(H)) res.headers.set(k, v)
  return res
}
export const config = { matcher: '/api/:path*' }
