import { addReport } from '../../../lib/report'
import { json, bad } from '../../../lib/db'
import type { ReportRequest } from '../../../../shared/types'

export async function POST(req: Request) {
  let b: ReportRequest
  try { b = await req.json() } catch { return bad('JSON invalid') }
  try { return json(await addReport(b)) } catch (e) { return bad((e as Error).message) }
}
