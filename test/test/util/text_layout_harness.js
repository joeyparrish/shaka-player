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

    // Disable suspendRenderingWhenHidden so the tests don't depend on the
    // video container actually intersecting the viewport.  On some devices
    // (e.g. Chromecast) the IntersectionObserver reports the test container as
    // not visible and suspends rendering, which would intermittently prevent
    // cues from being rendered at all.
    const config = shaka.util.PlayerConfiguration.createDefault().textDisplayer;
    config.suspendRenderingWhenHidden = false;
    this.textDisplayer.configure(config);
    this.textDisplayer.setTextVisibility(true);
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
