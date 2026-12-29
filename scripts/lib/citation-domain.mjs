// Citation identity differs from canonical sitemap identity: apex/www are the
// same public site, but unrelated subdomains, credentials and nonstandard ports are not.
export function isSiteCitation(raw,origin){
  const u=new URL(raw), site=new URL(origin);
  const domain=s=>s.hostname.toLowerCase().replace(/^www\./,'');
  return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!u.port&&domain(u)===domain(site);
}
