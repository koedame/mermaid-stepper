// The fragment of an address is anyone's to write, and the router decodes it as it reads the address:
// one with a "%" that starts no encoded character (a link cut in the middle of one, say) makes that
// fail, and the page is not shown. Such a fragment is written so that it can be decoded, before the
// router reads it.

/** A fragment that can be decoded: as it is, or with each of its "%" written as "%25", which is decoded to the "%" it was. */
export function decodable(hash: string): string {
  try {
    decodeURIComponent(hash);
    return hash;
  } catch {
    return hash.replace(/%/g, '%25');
  }
}

/**
 * Keeps the fragment of the address decodable: the one the site is opened at, and each the browser goes to.
 * Called while the theme is loaded, which is before the router is made: listeners of the window run in the
 * order they are added, so this one runs before the router's, and a popstate comes before the hashchange of
 * the same change.
 */
export function keepAddressDecodable(): void {
  const keep = (): void => {
    const hash = decodable(location.hash);
    // The fragment alone: an address made of the path would be another site's where the path starts with "//".
    if (hash !== location.hash) history.replaceState(history.state, '', hash);
  };
  keep();
  window.addEventListener('popstate', keep);
}

/** What is used of the router. */
interface Router {
  go(to: string): Promise<void>;
  onBeforeRouteChange?: (to: string) => unknown;
}

/** Keeps the fragment decodable of an address the router goes to by itself: that of a link of the page, which no popstate tells of. */
export function keepRoutesDecodable(router: Router): void {
  const before = router.onBeforeRouteChange;
  router.onBeforeRouteChange = (to) => {
    const [path = '', ...rest] = to.split('#');
    const hash = rest.length > 0 ? `#${rest.join('#')}` : '';
    if (decodable(hash) === hash) return before?.(to);
    void router.go(`${path}${decodable(hash)}`);
    return false;
  };
}
