import {describe,it,expect} from 'vitest';
import {activityFilters,auditCsv,type CompanyActivity} from './companyAudit';
describe('Company audit filters and export',()=>{
 it('includes the entire final local date and trims search terms',()=>{const r=activityFilters('2026-10-17','2026-10-19','','','','',' shipment ',50);expect(r.p_from).toBe(new Date('2026-10-17T00:00:00').toISOString());expect(r.p_to).toBe(new Date('2026-10-20T00:00:00').toISOString());expect(r.p_search).toBe('shipment');expect(r.p_offset).toBe(50);expect(r.p_actor).toBeNull();});
 it('quotes CSV content and neutralizes spreadsheet formula cells',()=>{const r={occurred_at:'2026-10-20',actor_name:'=HYPERLINK("bad")',actor_kind:'user',changed_fields:['metadata'],before_data:{amount:20},after_data:{amount:30},action:'UPDATE'} as CompanyActivity;const csv=auditCsv([r]);expect(csv).toContain('"\'=HYPERLINK(""bad"")"');expect(csv).toContain('"{""amount"":30}"');});
});
