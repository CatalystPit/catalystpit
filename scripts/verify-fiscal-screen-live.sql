-- Post-rebuild read-only reconciliation. No scheduled table scan.
-- Run after SEC fundamentals and screener jobs finish, using the completed
-- licensed US session date as $1, reviewed-cap symbols as $2, and
-- the same allowed SEC revenue tags as $3. No guessed fiscal dates.
WITH settings AS (SELECT $1::date AS as_of),
ranked AS (
  SELECT ticker, concept, period_start, period_end, val, tag, taxonomy, unit, kind, accn, source,
    row_number() OVER (PARTITION BY ticker ORDER BY period_end DESC) rn,
    lag(period_start) OVER (PARTITION BY ticker ORDER BY period_end DESC) newer_start,
    lag(period_end) OVER (PARTITION BY ticker ORDER BY period_end DESC) newer_end
  FROM sec_xbrl_facts
  WHERE concept='fiscal:revenue' AND source='sec:xbrl-companyfacts'
), checks AS (
  SELECT r.*, (period_start IS NOT NULL AND period_end <= as_of
    AND period_end-period_start BETWEEN 363 AND 370
    AND taxonomy='us-gaap' AND unit='USD' AND kind='duration'
    AND tag=ANY($3::text[]) AND val>=0 AND val < 'Infinity'::double precision
    AND accn ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'
    AND (rn=1 OR (newer_start-period_end=1 AND newer_end-period_end BETWEEN 364 AND 371))
  ) IS TRUE AS valid
  FROM ranked r CROSS JOIN settings
  WHERE rn<=6
), growth_inputs AS (
  SELECT ticker, max(period_end) AS end_date,
    count(*) FILTER(WHERE rn<=4 AND valid) AS n3,
    count(*) FILTER(WHERE rn<=6 AND valid) AS n5,
    count(DISTINCT tag) FILTER(WHERE rn<=4) AS tags3,
    count(DISTINCT tag) FILTER(WHERE rn<=6) AS tags5,
    max(val) FILTER(WHERE rn=1) AS latest,
    max(val) FILTER(WHERE rn=4) AS base3,
    max(val) FILTER(WHERE rn=6) AS base5
  FROM checks GROUP BY ticker
), expected_growth AS (
  SELECT ticker,end_date,
    CASE WHEN n3=4 AND tags3=1 AND base3>0 AND as_of-end_date BETWEEN 0 AND 550
       THEN (power(latest/base3,1.0/3)-1)*100 END AS growth3,
    CASE WHEN n5=6 AND tags5=1 AND base5>0 AND as_of-end_date BETWEEN 0 AND 550
       THEN (power(latest/base5,1.0/5)-1)*100 END AS growth5
  FROM growth_inputs CROSS JOIN settings
), truth AS (
  SELECT s.ticker,s.asset_type,s.price,s.market_cap,s.p_fcf,s.fcf_fiscal_year_end,s.revenue_fiscal_year_end,
    s.sales_growth_3y,s.sales_growth_5y,f.free_cash_flow,f.source,f.fcf_fiscal_year_end AS expected_fcf_end,
    e.end_date AS expected_rev_end,e.growth3,e.growth5,
    ocf.val AS ocf_fact, capex.val AS capex_fact,
    CASE WHEN s.asset_type='Stock' AND s.price>0 AND s.market_cap>0 AND f.source='sec'
      AND f.free_cash_flow>0 AND as_of-f.fcf_fiscal_year_end BETWEEN 0 AND 550
      AND NOT(s.ticker=ANY($2::text[]))
      THEN s.market_cap/f.free_cash_flow END AS expected_pfcf
  FROM screener_stocks s CROSS JOIN settings
  LEFT JOIN screener_fundamentals f USING(ticker)
  LEFT JOIN expected_growth e USING(ticker)
  LEFT JOIN sec_xbrl_facts ocf ON ocf.ticker=s.ticker AND ocf.concept='fiscal:operatingCashFlow'
    AND ocf.period_end=f.fcf_fiscal_year_end AND ocf.source='sec:xbrl-companyfacts'
    AND ocf.kind='duration' AND ocf.unit='USD' AND ocf.taxonomy='us-gaap'
  LEFT JOIN sec_xbrl_facts capex ON capex.ticker=s.ticker AND capex.concept='fiscal:capex'
    AND capex.period_end=ocf.period_end AND capex.period_start=ocf.period_start AND capex.source='sec:xbrl-companyfacts'
    AND capex.kind='duration' AND capex.unit='USD' AND capex.taxonomy='us-gaap'
)
SELECT asset_type, count(*) AS securities,
  count(p_fcf) AS pfcf_covered, count(sales_growth_3y) AS growth3_covered, count(sales_growth_5y) AS growth5_covered,
  count(*) FILTER(WHERE (sales_growth_3y IS NULL) <> (growth3 IS NULL)
    OR abs(sales_growth_3y-growth3)>1e-7*greatest(1,abs(growth3))) AS growth3_mismatch,
  count(*) FILTER(WHERE (sales_growth_5y IS NULL) <> (growth5 IS NULL)
    OR abs(sales_growth_5y-growth5)>1e-7*greatest(1,abs(growth5))) AS growth5_mismatch,
  count(*) FILTER(WHERE (sales_growth_3y IS NOT NULL OR sales_growth_5y IS NOT NULL)
    AND revenue_fiscal_year_end IS DISTINCT FROM expected_rev_end) AS revenue_date_mismatch,
  count(*) FILTER(WHERE p_fcf IS NOT NULL AND (expected_pfcf IS NULL OR abs(p_fcf-expected_pfcf)>1e-7*greatest(1,abs(expected_pfcf))
    OR expected_fcf_end IS DISTINCT FROM fcf_fiscal_year_end OR ocf_fact IS NULL OR capex_fact IS NULL
    OR abs(free_cash_flow-(ocf_fact-abs(capex_fact)))>1e-7*greatest(1,abs(free_cash_flow)))) AS pfcf_mismatch,
  count(*) FILTER(WHERE expected_pfcf IS NOT NULL AND p_fcf IS NULL) AS eligible_pfcf_missing
FROM truth GROUP BY asset_type ORDER BY securities DESC;
