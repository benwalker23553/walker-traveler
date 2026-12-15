-- Next-job queue (Ben, Dec 15): customer demand per part, for ranking each area's "Ready to work" list.
-- Read-only. One row per part key: the earliest open customer need for that part, directly or through
-- the traveler BOM (secure.trav_bom), up to two levels down (e.g. a can that goes into a filter that is on order).
-- Ship date rule (Ben): use the Sage ship_by; when it is blank or equals the SO date (Sage default), use SO date + 30 and flag it (dflt).
-- Sales order lines older than 12 months are left out (zombie orders, report-only per Ben). Labor/freight lines are left out.
-- Cost: ~0.2 s on 1,400 SO lines. Tablets call it at most every 20 minutes.
create or replace function public.job_demand()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'secure'
as $function$
begin
  if not is_shop() then raise exception 'not allowed'; end if;
  return coalesce((with
    so as materialized (
      select upper(regexp_replace(coalesce(i.pn,''),'[^A-Za-z0-9]','','g')) k, s.so, s.so_date, s.cust,
             (s.ship_by is null or s.ship_by = s.so_date) dflt,
             case when s.ship_by is null or s.ship_by = s.so_date then s.so_date + 30 else s.ship_by end eff,
             greatest(s.qty - s.shipped - coalesce(_pack_pending(s.so, s.line, s.shipped),0), 0) open_q
        from secure.sage_so s join secure.sage_items i on i.rec = s.item_rec
       where s.qty > s.shipped and s.so_date > current_date - 365 and coalesce(i.pn,'') !~* '^(labor|freight|ship)'),
    d0 as (select * from so where open_q > 0 and k <> ''),
    b as materialized (select distinct upper(regexp_replace(asm_pn,'[^A-Za-z0-9]','','g')) a, upper(regexp_replace(comp_pn,'[^A-Za-z0-9]','','g')) c
                         from secure.trav_bom where qty > 0),
    d1 as (select b.c k, d0.so, d0.so_date, d0.cust, d0.dflt, d0.eff from d0 join b on b.a = d0.k where b.c <> d0.k),
    d2 as (select b.c k, d1.so, d1.so_date, d1.cust, d1.dflt, d1.eff from d1 join b on b.a = d1.k where b.c <> d1.k),
    allk as (select k, so, so_date, cust, dflt, eff, 0 lvl from d0
             union all select k, so, so_date, cust, dflt, eff, 1 from d1
             union all select k, so, so_date, cust, dflt, eff, 2 from d2),
    cnt as (select k, count(distinct so) sos from allk group by k),
    best as (select distinct on (k) k, eff, dflt, so_date, so, cust, lvl from allk order by k, eff, so_date, lvl)
    select jsonb_agg(jsonb_build_object('k', b.k, 'eff', b.eff, 'dflt', b.dflt, 'so_date', b.so_date, 'so', b.so, 'cust', b.cust, 'lvl', b.lvl, 'sos', c.sos))
      from best b join cnt c using (k)), '[]'::jsonb);
end $function$;

revoke all on function public.job_demand() from public, anon;
grant execute on function public.job_demand() to authenticated;
