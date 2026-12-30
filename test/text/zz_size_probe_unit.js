/*! @license
 * Shaka Player
 * Copyright 2016 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// TEMPORARY: not to be merged.  Measures what each lab browser can show and
// capture, to choose a size for screenshot-based layout tests.  Quarantined, so
// it only runs with --quarantined, as it always fails on purpose to report
// what it found.  See HANDOFF.md.
describe('SizeProbe', () => {
  quarantinedIt('reports the window and screen sizes', async () => {
    // A large element in the top-left corner, with a label every 160px in each
    // direction.  Its own size is reported, and it shows how much is visible
    // if a screenshot is added back.
    const element =
      /** @type {!HTMLElement} */(document.createElement('div'));
    element.style.position = 'fixed';
    element.style.top = '0';
    element.style.left = '0';
    element.style.width = '1920px';
    element.style.height = '1080px';
    element.style.margin = '0';
    element.style.padding = '0';
    element.style.zIndex = '1000';
    element.style.backgroundColor = 'green';
    element.style.backgroundImage =
        'repeating-linear-gradient(90deg, transparent 0 158px, ' +
        'white 158px 160px), repeating-linear-gradient(0deg, ' +
        'transparent 0 158px, white 158px 160px)';
    for (let x = 0; x < 1920; x += 160) {
      for (let y = 0; y < 1080; y += 160) {
        const label =
          /** @type {!HTMLElement} */(document.createElement('span'));
        label.textContent = x + ',' + y;
        label.style.position = 'absolute';
        label.style.left = (x + 4) + 'px';
        label.style.top = (y + 4) + 'px';
        label.style.font = '20px sans-serif';
        label.style.color = 'white';
        element.appendChild(label);
      }
    }
    document.body.appendChild(element);

    // The window was maximized before the tests started, where possible.
    /** @type {!Object<string, *>} */
    const diag = {
      maximize: window['shakaMaximizeResult'] || null,
      availWidth: window.screen.availWidth,
      availHeight: window.screen.availHeight,
      // The window's outer size, minus its inner size, is its browser chrome.
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      screenX: window.screenX,
      screenY: window.screenY,
      availLeft: window.screen['availLeft'],
      availTop: window.screen['availTop'],
      userAgent: navigator.userAgent,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      clientWidth: document.documentElement.clientWidth,
      clientHeight: document.documentElement.clientHeight,
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
      devicePixelRatio: window.devicePixelRatio,
      visualViewport: window.visualViewport ? {
        width: window.visualViewport.width,
        height: window.visualViewport.height,
        scale: window.visualViewport.scale,
      } : null,
      elementRect: JSON.stringify(element.getBoundingClientRect()),
    };

    diag['screenshotSupported'] = await shaka.test.LayoutTests.supported();

    document.body.removeChild(element);
    fail('DIAG ' + JSON.stringify(diag));
  });
});
