// Production is opt-in. A preview or a local trial flag must never register a
// production client, select a directory, or change the consent policy.
export function bookingConfig(env, {test, nativeLab, lp, booking}) {
  const mode = env.LP_BOOKING_MODE || 'independent';
  const enabled = mode !== 'independent';
  const guarded = mode === 'guarded';
  const legacyDemo = !enabled && test && nativeLab && env.LP_BOOKING_DEMO_SSO === '1';
  const share = env.LP_BOOKING_SHARE_USERNAME === '1';
  const direct = enabled || (legacyDemo && share && env.LP_BOOKING_DIRECT_ENTRY === '1');
  if (!['independent', 'oidc', 'guarded'].includes(mode) || (enabled && !share))
    throw Error('Invalid Booking mode or missing username sharing policy');
  const port = value => {
    if (!/^\d{4,5}$/.test(value) || +value < 1024 || +value > 65535) throw Error('Invalid loopback port');
    return Number(value);
  };
  const localDual = !enabled && direct && env.LP_LOCAL_DUAL === '1';
  const drewes = localDual ? 'https://drewes.localhost:19445' : env.LP_DREWES_ORIGIN || null;
  if (drewes) {
    const url = new URL(drewes);
    if (!direct || url.origin !== drewes || url.protocol !== 'https:' ||
        [lp, booking].some(s=>new URL(s).hostname===url.hostname) || (test ? drewes !== 'https://drewes.localhost:19445'
          : !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(url.hostname) || url.hostname.endsWith('.localhost')))
      throw Error('Invalid registered Drewes origin');
  }
  const drewesPort = localDual ? 19582 : drewes ? port(env.LP_DREWES_DIRECTORY_PORT) : null;
  const upstreamPort = guarded ? port(env.LP_BOOKING_UPSTREAM_PORT) : null;
  const reserved = test ? [19415,19443,19444,19445,19482] : [18915,18082,18636];
  const ports = [...reserved, ...[drewesPort,upstreamPort].filter(Boolean)];
  if (new Set(ports).size !== ports.length) throw Error('Loopback port collision');
  return {enabled,guarded,legacyDemo,share,direct,drewes,drewesPort,upstreamPort,
    // Only the historical, explicitly isolated test can mount the old client.
    preview: test && !enabled && !direct && env.LP_BOOKING_PREVIEW === '1',
    archivedDirectory: localDual || Boolean(test && nativeLab && drewes && env.LP_TEST_ARCHIVED_DREWES === '1')};
}
