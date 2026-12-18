import {createRemoteJWKSet, jwtVerify} from "jose";

export function createAccessCheck({team, audience, email, verify, now=Date.now}) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(team) || !/^[a-f0-9]{64}$/.test(audience) ||
      !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error("Exact Cloudflare team, application audience and authorized email are required");
  }
  const issuer = "https://" + team + ".cloudflareaccess.com";
  const check = verify ?? ((token, opts) => jwtVerify(token, keys, opts));
  const keys = verify ? null : createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer), {timeoutDuration:4000});
  return async header => {
    if (typeof header !== "string" || header.length > 8192 ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(header)) return false;
    try {
      const {payload} = await check(header,{issuer,audience,algorithms:["RS256"],requiredClaims:["exp","iss","aud","sub","email"]});
      if (payload.type !== "app" || typeof payload.sub !== "string" || !payload.sub || typeof payload.email !== "string" ||
          payload.email.toLowerCase() !== email.toLowerCase() || !Number.isFinite(payload.exp) ||
          payload.exp * 1000 <= now()) return false;
      return {expires:payload.exp*1000};
    } catch { return false; }
  };
}
