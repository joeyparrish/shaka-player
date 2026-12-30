/*! @license
 * Shaka Player
 * Copyright 2016 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Sets up UITextDisplayer in a video container for layout tests, parses and
 * displays text in it, and measures where the text was laid out.  This one
 * measures the DOM.  Subclasses measure screenshots instead.
 *
 * The container is 16:9, like a fullscreen player, with the UI's styles.
 * There is no video playing in it.  By default it is 1280x720.  With
 * fitToViewport, it is as large as fits in the browser's viewport instead, for
 * screenshots, which can only capture the viewport.  The cue font and the
 * tolerance are scaled with the container, so text wraps the same way at any
 * size, and tests can use fractions of width and height.
 *
 * Call beforeAll(), beforeEach(), afterEach(), and afterAll() from the
 * corresponding Jasmine functions.
 */
shaka.test.TextLayoutHarness = class {
  /**
   * @param {boolean=} fitToViewport
   */
  constructor(fitToViewport = false) {
    /** @private {boolean} */
    this.fitToViewport_ = fitToViewport;

    /** @private {HTMLLinkElement} */
    this.cssLink_ = null;

    /** @private {HTMLStyleElement} */
    this.fontStyle_ = null;

    /** @type {HTMLElement} */
    this.videoContainer = null;

    /** @type {shaka.test.FakeVideo} */
    this.video = null;

    /** @private {Object} */
    this.player_ = null;

    /** @type {shaka.text.UITextDisplayer} */
    this.textDisplayer = null;

    /**
     * The width of the video container, in CSS pixels.  Set by beforeAll().
     * @type {number}
     */
    this.width = shaka.test.TextLayoutHarness.WIDTH;

    /**
     * The height of the video container, in CSS pixels.  Set by beforeAll().
     * @type {number}
     */
    this.height = shaka.test.TextLayoutHarness.HEIGHT;

    /**
     * How far a measured edge may be from where it is expected, in CSS pixels.
     * Scaled with the container.  Set by beforeAll().
     * @type {number}
     */
    this.tolerance = shaka.test.TextLayoutHarness.TOLERANCE;

    /**
     * True if the boxes this measures include their text, which tests can use
     * to tell boxes apart.  Screenshots can't read text.
     * @type {boolean}
     */
    this.measuresText = true;
  }

  /** @return {!Promise} */
  async beforeAll() {
    const TextLayoutHarness = shaka.test.TextLayoutHarness;

    this.cssLink_ =
      /** @type {!HTMLLinkElement} */(document.createElement('link'));
    await shaka.test.UiUtils.setupCSS(this.cssLink_);

    if (this.fitToViewport_) {
      // The largest 16:9 area that fits in the viewport.
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;
      this.width = Math.floor(Math.min(viewportWidth, viewportHeight * 16 / 9));
      this.height = Math.floor(this.width * 9 / 16);
    }
    const scale = this.height / TextLayoutHarness.HEIGHT;
    this.tolerance = TextLayoutHarness.TOLERANCE * Math.max(scale, 1);

    // There's no actual video inside this container, but subtitles will be
    // positioned within this space.
    const videoContainer =
      /** @type {!HTMLElement} */(document.createElement('div'));
    // Some of the styles in our CSS, such as the font, are only applied within
    // this class.
    videoContainer.classList.add('shaka-video-container');
    videoContainer.classList.add('shaka-text-layout-test');
    videoContainer.style.position = 'fixed';
    videoContainer.style.top = '0';
    videoContainer.style.left = '0';
    videoContainer.style.width = this.width + 'px';
    videoContainer.style.height = this.height + 'px';
    videoContainer.style.margin = '0';
    videoContainer.style.padding = '0';
    document.body.appendChild(videoContainer);
    this.videoContainer = videoContainer;

    // Scale the UI's default cue font with the container, so that text wraps
    // the same way at any size.  At 1280x720, this is the UI's own 20px.
    this.fontStyle_ =
      /** @type {!HTMLStyleElement} */(document.createElement('style'));
    this.fontStyle_.textContent =
        '.shaka-text-layout-test .shaka-text-container { font-size: ' +
        (TextLayoutHarness.FONT_SIZE * scale) + 'px !important; }';
    document.head.appendChild(this.fontStyle_);

    const video = new shaka.test.FakeVideo();
    this.video = video;
    this.player_ = {
      getMediaElement: () => video,
      getVideoContainer: () => videoContainer,
      getPlaybackRate: () => video.playbackRate,
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    await shaka.test.LayoutTests.waitForFont('Roboto');
  }

  /**
   * Creates a new text displayer, with the time at 1 second, when the cues in
   * most tests are showing.
   */
  beforeEach() {
    this.video.currentTime = 1;

    /** @suppress {checkTypes} */
    this.textDisplayer = new shaka.text.UITextDisplayer(this.player_);
    this.textDisplayer.configure(this.createConfig());
    this.textDisplayer.setTextVisibility(true);
  }

  /**
   * @return {shaka.extern.TextDisplayerConfiguration} The configuration of
   *   the text displayer.
   */
  createConfig() {
    // Disable suspendRenderingWhenHidden so the tests don't depend on the
    // video container actually intersecting the viewport.  On some devices
    // (e.g. Chromecast) the IntersectionObserver reports the test container as
    // not visible and suspends rendering, which would intermittently prevent
    // cues from being rendered at all.
    const config = shaka.util.PlayerConfiguration.createDefault().textDisplayer;
    config.suspendRenderingWhenHidden = false;
    return config;
  }

  /** @return {!Promise} */
  async afterEach() {
    await this.textDisplayer.destroy();
    this.textDisplayer = null;
  }

  afterAll() {
    document.body.removeChild(this.videoContainer);
    this.videoContainer = null;
    document.head.removeChild(this.fontStyle_);
    this.fontStyle_ = null;
    document.head.removeChild(this.cssLink_);
    this.cssLink_ = null;
  }

  /**
   * Fetches a test asset, then parses and displays it.
   *
   * @param {string} name The file name in text-positioning, ending in .vtt or
   *   .ttml.
   * @return {!Promise<shaka.test.TextLayoutMeasurement.Layout>}
   */
  async displayAsset(name) {
    const uri = '/base/test/test/assets/text-positioning/' + name;
    let parser;
    if (name.endsWith('.vtt')) {
      parser = new shaka.text.VttTextParser();
    } else if (name.endsWith('.ttml')) {
      parser = new shaka.text.TtmlTextParser();
    } else {
      throw new Error('Unknown text format: ' + name);
    }

    const data = await shaka.test.Util.fetch(uri);
    this.append(shaka.util.BufferUtils.toUint8(data), parser, uri);
    return this.waitForStableLayout();
  }

  /**
   * Parses and displays WebVTT.
   *
   * @param {!Array<string>} lines The lines after the WEBVTT header.
   * @return {!Promise<shaka.test.TextLayoutMeasurement.Layout>}
   */
  displayVtt(lines) {
    this.appendVtt(lines);
    return this.waitForStableLayout();
  }

  /**
   * Parses WebVTT and appends the cues to the displayer, without waiting for
   * them to be laid out.
   *
   * @param {!Array<string>} lines The lines after the WEBVTT header.
   */
  appendVtt(lines) {
    const text = ['WEBVTT', ''].concat(lines).join('\n') + '\n';
    this.appendText(text, new shaka.text.VttTextParser());
  }

  /**
   * Parses and displays TTML.
   *
   * @param {!Array<string>} headLines The contents of the head element.
   * @param {!Array<string>} divLines The contents of the div in the body.
   * @return {!Promise<shaka.test.TextLayoutMeasurement.Layout>}
   */
  displayTtml(headLines, divLines) {
    const text = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<tt xml:lang="en" xmlns="http://www.w3.org/ns/ttml"',
      '    xmlns:tts="http://www.w3.org/ns/ttml#styling">',
      '<head>',
      ...headLines,
      '</head>',
      '<body><div>',
      ...divLines,
      '</div></body>',
      '</tt>',
    ].join('\n');
    return this.displayText(text, new shaka.text.TtmlTextParser());
  }

  /**
   * Parses and displays text.
   *
   * @param {string} text
   * @param {shaka.extern.TextParser} parser
   * @return {!Promise<shaka.test.TextLayoutMeasurement.Layout>}
   */
  displayText(text, parser) {
    this.appendText(text, parser);
    return this.waitForStableLayout();
  }

  /**
   * Parses text and appends the cues to the displayer, without waiting for
   * them to be laid out.
   *
   * @param {string} text
   * @param {shaka.extern.TextParser} parser
   */
  appendText(text, parser) {
    const data =
        shaka.util.BufferUtils.toUint8(shaka.util.StringUtils.toUTF8(text));
    this.append(data, parser, /* uri= */ null);
  }

  /**
   * Parses data and appends the cues to the displayer.
   *
   * @param {!Uint8Array} data
   * @param {shaka.extern.TextParser} parser
   * @param {?string} uri
   */
  append(data, parser, uri) {
    /** @type {shaka.extern.TextParser.TimeContext} */
    const time = {
      periodStart: 0,
      segmentStart: 0,
      segmentEnd: 100,
      vttOffset: 0,
      isMpegTs: false,
    };
    const cues = parser.parseMedia(data, time, uri, /* images= */ []);
    this.textDisplayer.append(cues);
  }

  /**
   * Waits for the text to be laid out, and for that layout to settle.
   *
   * @return {!Promise<shaka.test.TextLayoutMeasurement.Layout>}
   */
  waitForStableLayout() {
    return shaka.test.TextLayoutMeasurement.waitForStableLayout(
        /** @type {!HTMLElement} */(this.videoContainer));
  }

  /**
   * Returns the rect of a piece of rendered text, failing if there is none.
   *
   * @param {string} text
   * @return {shaka.test.TextLayoutMeasurement.Rect}
   */
  findText(text) {
    const rect = shaka.test.TextLayoutMeasurement.findText(
        /** @type {!HTMLElement} */(this.videoContainer), text);
    if (!rect) {
      throw new Error('Text not rendered: ' + text);
    }
    return rect;
  }

  /**
   * Expects exactly one box, and returns it.
   *
   * @param {shaka.test.TextLayoutMeasurement.Layout} layout
   * @return {shaka.test.TextLayoutMeasurement.Box}
   */
  static onlyBox(layout) {
    expect(layout.boxes.length).withContext('number of boxes').toBe(1);
    return layout.boxes[0];
  }

  /**
   * Returns the rect of the text in a box, failing if there is no text.
   *
   * @param {shaka.test.TextLayoutMeasurement.Box} box
   * @return {shaka.test.TextLayoutMeasurement.Rect}
   */
  static textRectOf(box) {
    if (!box.textRect) {
      throw new Error('No rendered text in box: ' + JSON.stringify(box));
    }
    return box.textRect;
  }
};

/**
 * The width of the video container, in pixels.
 * @const {number}
 */
shaka.test.TextLayoutHarness.WIDTH = 1280;

/**
 * The height of the video container, in pixels.
 * @const {number}
 */
shaka.test.TextLayoutHarness.HEIGHT = 720;

/**
 * How far a measured edge may be from where it is expected, in pixels, to
 * allow for rounding and font differences between platforms.  This is at the
 * default size, and is scaled up with larger containers.
 * @const {number}
 */
shaka.test.TextLayoutHarness.TOLERANCE = 5;

/**
 * The font size of cues at the default size, in pixels: the UI's own default
 * font size for the text container.  It is scaled with the container.
 * @const {number}
 */
shaka.test.TextLayoutHarness.FONT_SIZE = 20;


/**
 * A driver that measures screenshots of UITextDisplayer, rather than the DOM.
 *
 * The text and its background are both painted in one color, so each line of
 * text is a solid band of it.  Karma takes a screenshot of the video container
 * through WebDriver, and finds the areas in that color.  Nothing is compared to
 * reference images.
 *
 * Screenshots can't read text, or tell a box from the text in it, so the boxes
 * this reports are the painted areas: rect and textRect are the same, and text
 * is empty.  Lines are told apart by the gaps between their backgrounds.  The
 * screenshots are saved with the extension .png-new in the screenshots folder,
 * for review.
 *
 * Only for browsers that can take screenshots.  See
 * shaka.test.LayoutTests.supported().
 */
shaka.test.ScreenshotTextLayoutHarness =
class extends shaka.test.TextLayoutHarness {
  constructor() {
    super(/* fitToViewport= */ true);

    this.measuresText = false;

    /**
     * The height of a line of text in the default font, measured by
     * beforeAll().  Used for boxes with only one line, where the height of a
     * line can't be measured from the distance between lines.
     * @private {number}
     */
    this.defaultLineHeight_ = 0;
  }

  /** @override */
  async beforeAll() {
    const ScreenshotTextLayoutHarness = shaka.test.ScreenshotTextLayoutHarness;

    await super.beforeAll();
    const videoContainer = /** @type {!HTMLElement} */(this.videoContainer);
    videoContainer.id = ScreenshotTextLayoutHarness.CONTAINER_ID_;

    // Measure the distance between two lines of text in the default font.
    this.beforeEach();
    try {
      const layout = await this.displayVtt([
        '00:00:00.000 --> 00:00:05.000',
        'Line one',
        'Line two',
      ]);
      if (layout.boxes.length == 1 && layout.boxes[0].lineCount == 2) {
        this.defaultLineHeight_ = layout.boxes[0].lineHeight;
      } else {
        console.warn('Unable to measure the default line height: ' +
            JSON.stringify(layout));
      }
    } finally {
      await this.afterEach();
    }
  }

  /** @override */
  createConfig() {
    const ScreenshotTextLayoutHarness = shaka.test.ScreenshotTextLayoutHarness;
    const config = super.createConfig();
    config.fontColor = ScreenshotTextLayoutHarness.COLOR_;
    config.backgroundColor = ScreenshotTextLayoutHarness.COLOR_;
    return config;
  }

  /**
   * Waits for the text to be laid out, and for that layout to settle, then
   * measures a screenshot of it.
   *
   * @override
   */
  async waitForStableLayout() {
    await super.waitForStableLayout();
    const measurement = await this.takeScreenshot_();
    return this.toLayout_(measurement);
  }

  /** @override */
  findText(text) {
    throw new Error('Screenshots can\'t find text: ' + text);
  }

  /**
   * Asks Karma to take a screenshot of the video container and find the areas
   * painted in the color of the text.
   *
   * @return {!Promise<shaka.test.ScreenshotTextLayoutHarness.Measurement>}
   * @private
   */
  async takeScreenshot_() {
    const ScreenshotTextLayoutHarness = shaka.test.ScreenshotTextLayoutHarness;

    const videoContainer = /** @type {!HTMLElement} */(this.videoContainer);
    const rect = videoContainer.getBoundingClientRect();
    const params = {
      selector: '#' + ScreenshotTextLayoutHarness.CONTAINER_ID_,
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
      // For cropping a screenshot of the viewport, if the driver can't take
      // one of an element.  This is the width that has best matched those
      // screenshots.
      viewportWidth: window.innerWidth,
      color: ScreenshotTextLayoutHarness.COLOR_.substr(1),
      tolerance: ScreenshotTextLayoutHarness.COLOR_TOLERANCE_,
      name: ScreenshotTextLayoutHarness.nextScreenshotName_(),
    };

    // The id param of this page tells Karma which browser this is.
    let query = location.search;
    goog.asserts.assert(query.includes('id='), 'No ID in URL!');
    for (const key in params) {
      query += '&' + key + '=' + encodeURIComponent(String(params[key]));
    }

    const buffer = await shaka.test.Util.fetch('/screenshot/measure' + query);
    const json = shaka.util.StringUtils.fromUTF8(buffer);
    const measurement =
    /** @type {shaka.test.ScreenshotTextLayoutHarness.Measurement} */(
        JSON.parse(json));

    if (measurement.errors.length &&
        !ScreenshotTextLayoutHarness.loggedErrors_) {
      // Log this once, to show which way of taking screenshots works.
      ScreenshotTextLayoutHarness.loggedErrors_ = true;
      console.warn('Screenshots taken by ' + measurement.method + ', after: ' +
          measurement.errors.join('; '));
    }
    return measurement;
  }

  /**
   * Groups the painted areas into boxes.
   *
   * Each line of text is an area, separated from the next by the unpainted
   * part of its line box.  Areas that are closer than half a line apart are
   * lines of the same box.  That also groups cues that are stacked against
   * each other, which can't be told apart without their text.
   *
   * @param {shaka.test.ScreenshotTextLayoutHarness.Measurement} measurement
   * @return {shaka.test.TextLayoutMeasurement.Layout}
   * @private
   */
  toLayout_(measurement) {
    const ScreenshotTextLayoutHarness = shaka.test.ScreenshotTextLayoutHarness;

    // Areas less than a couple of pixels across are edges of other things
    // that came close to the color, not text.
    const areas = measurement.areas.filter((area) => {
      return area.right - area.left >= 2 && area.bottom - area.top >= 2;
    });

    /** @type {!Array<!Array<shaka.test.ScreenshotTextLayoutHarness.Area>>} */
    const groups = areas.map((area) => [area]);
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < groups.length && !merged; i++) {
        for (let j = i + 1; j < groups.length && !merged; j++) {
          const near = groups[i].some((a) => groups[j].some((b) => {
            return ScreenshotTextLayoutHarness.areNear_(a, b);
          }));
          if (near) {
            groups[i].push(...groups[j]);
            groups.splice(j, 1);
            merged = true;
          }
        }
      }
    }

    const boxes = groups.map((group) => this.toBox_(group));

    // Sort in reading order, as boxes in the DOM mostly are.
    boxes.sort((a, b) => {
      if (Math.abs(a.rect.top - b.rect.top) > this.tolerance) {
        return a.rect.top - b.rect.top;
      }
      return a.rect.left - b.rect.left;
    });

    return {width: this.width, height: this.height, boxes};
  }

  /**
   * @param {!Array<shaka.test.ScreenshotTextLayoutHarness.Area>} lines The
   *   painted areas of the lines in a box.
   * @return {shaka.test.TextLayoutMeasurement.Box}
   * @private
   */
  toBox_(lines) {
    const left = Math.min(...lines.map((line) => line.left));
    const top = Math.min(...lines.map((line) => line.top));
    const right = Math.max(...lines.map((line) => line.right));
    const bottom = Math.max(...lines.map((line) => line.bottom));
    /** @type {shaka.test.TextLayoutMeasurement.Rect} */
    const rect = {
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
    };

    // Lines of vertical text are taller than they are wide, and stack
    // sideways.
    const isVertical = lines.every((line) => {
      return line.bottom - line.top > line.right - line.left;
    });
    const starts = lines.map((line) => isVertical ? line.left : line.top);
    starts.sort((a, b) => a - b);

    // The distance between the starts of the first and last lines, divided
    // evenly, is the height of a line box, including the part of it that
    // isn't painted.
    let lineHeight = this.defaultLineHeight_;
    if (starts.length > 1) {
      lineHeight =
          (starts[starts.length - 1] - starts[0]) / (starts.length - 1);
    }

    return {
      text: '',
      rect,
      textRect: rect,
      lineHeight,
      lineCount: lines.length,
    };
  }

  /**
   * Returns true if two painted areas are closer than half the thickness of
   * the thinner one, which is less than half a line apart.
   *
   * @param {shaka.test.ScreenshotTextLayoutHarness.Area} a
   * @param {shaka.test.ScreenshotTextLayoutHarness.Area} b
   * @return {boolean}
   * @private
   */
  static areNear_(a, b) {
    const thickness = (area) => {
      return Math.min(area.right - area.left, area.bottom - area.top);
    };
    const gap = Math.min(thickness(a), thickness(b)) / 2;
    return a.left - gap <= b.right && b.left <= a.right + gap &&
        a.top - gap <= b.bottom && b.top <= a.bottom + gap;
  }

  /**
   * @return {string} A name for the next screenshot, from the name of the
   *   spec that is running.
   * @private
   */
  static nextScreenshotName_() {
    const ScreenshotTextLayoutHarness = shaka.test.ScreenshotTextLayoutHarness;
    const specName = ScreenshotTextLayoutHarness.currentSpecName_ || 'setup';
    const count = (ScreenshotTextLayoutHarness.screenshotCounts_.get(
        specName) || 0) + 1;
    ScreenshotTextLayoutHarness.screenshotCounts_.set(specName, count);

    // Karma only accepts letters, digits, dashes, and underscores.
    let name = specName.replace(/[^a-zA-Z0-9_-]+/g, '-').substr(0, 150);
    if (count > 1) {
      name += '-' + count;
    }
    return name;
  }
};

/**
 * @typedef {{
 *   left: number,
 *   top: number,
 *   right: number,
 *   bottom: number,
 *   pixels: number,
 * }}
 *
 * @property {number} left
 * @property {number} top
 * @property {number} right
 * @property {number} bottom
 *   The bounds of an area painted in the color, in CSS pixels, relative to
 *   the video container.
 * @property {number} pixels
 *   The number of pixels of the screenshot in the area.
 */
shaka.test.ScreenshotTextLayoutHarness.Area;

/**
 * @typedef {{
 *   method: string,
 *   errors: !Array<string>,
 *   scale: number,
 *   captureWidth: number,
 *   captureHeight: number,
 *   areas: !Array<shaka.test.ScreenshotTextLayoutHarness.Area>,
 * }}
 *
 * @property {string} method
 *   How the screenshot was taken: "element", for a screenshot of the video
 *   container, or "viewport", for one of the viewport, cropped to it.
 * @property {!Array<string>} errors
 *   Why the ways tried before that one failed.
 * @property {number} scale
 *   The number of pixels of the screenshot per CSS pixel.
 * @property {number} captureWidth
 * @property {number} captureHeight
 *   The size of the screenshot, in its own pixels.
 * @property {!Array<shaka.test.ScreenshotTextLayoutHarness.Area>} areas
 *   The areas painted in the color.
 */
shaka.test.ScreenshotTextLayoutHarness.Measurement;

/**
 * The color of the text and its background.  It should appear nowhere else in
 * the video container.
 *
 * @private {string}
 * @const
 */
shaka.test.ScreenshotTextLayoutHarness.COLOR_ = '#ff00ff';

/**
 * How far each channel of a pixel may be from the color, out of 255, for the
 * pixel to count as painted in it.
 *
 * @private {number}
 * @const
 */
shaka.test.ScreenshotTextLayoutHarness.COLOR_TOLERANCE_ = 64;

/**
 * The id of the video container, which Karma uses to find it.
 *
 * @private {string}
 * @const
 */
shaka.test.ScreenshotTextLayoutHarness.CONTAINER_ID_ = 'shaka-text-layout-test';

/** @private {boolean} */
shaka.test.ScreenshotTextLayoutHarness.loggedErrors_ = false;

/**
 * The full name of the spec that is running, for naming screenshots.
 *
 * @private {string}
 */
shaka.test.ScreenshotTextLayoutHarness.currentSpecName_ = '';

/**
 * The number of screenshots taken in each spec.
 *
 * @private {!Map<string, number>}
 */
shaka.test.ScreenshotTextLayoutHarness.screenshotCounts_ = new Map();

// Jasmine has no API for the name of the spec that is running, so follow it
// with a reporter.
jasmine.getEnv().addReporter({
  'specStarted': (result) => {
    shaka.test.ScreenshotTextLayoutHarness.currentSpecName_ =
        result['fullName'];
  },
  'specDone': () => {
    shaka.test.ScreenshotTextLayoutHarness.currentSpecName_ = '';
  },
});
