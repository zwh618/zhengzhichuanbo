(() => {
  const bundle = new URL('flex.js', document.currentScript.src);
  let loading;

  // Both galleries request this bundle as they approach the viewport.
  window.loadArchiveVisuals = () => {
    if (window.PoliticalFlex) return Promise.resolve(window.PoliticalFlex);
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = bundle.href;
        script.onload = () => resolve(window.PoliticalFlex);
        script.onerror = () => {
          loading = undefined;
          script.remove();
          reject(new Error('画廊加载失败'));
        };
        document.head.append(script);
      });
    }
    return loading;
  };
})();
