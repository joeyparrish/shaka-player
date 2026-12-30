/*! @license
 * Shaka Player
 * Copyright 2016 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// TODO: Rebuild these on screenshots that are scanned for known colors, like
// the drivers in ui_text_displayer_positioning_integration.js, rather than
// compared to reference images, and enable them again.  The comparison was
// removed, so these can't run until then.
xfilterDescribe('WebVTT layout', shaka.test.TextLayoutTests.supported, () => {
  /** @type {shaka.test.TextLayoutTests} */
  let helper;

  describe('using UI', () => {
    beforeAll(async () => {
      helper = new shaka.test.DomTextLayoutTests('webvtt-ui');

      await helper.beforeAll();
    });

    beforeEach(async () => {
      await helper.beforeEach();
    });

    afterEach(async () => {
      await helper.afterEach();
    });

    afterAll(async () => {
      await helper.afterAll();
    });

    defineTests();
  });

  const nativeSupported = shaka.test.NativeTextLayoutTests.supported;
  // TODO: Measure native rendering in screenshots, rather than comparing them
  // to reference images, and enable these again.
  xfilterDescribe('using browser-native rendering', nativeSupported, () => {
    beforeAll(async () => {
      helper = new shaka.test.NativeTextLayoutTests('webvtt-native');

      await helper.beforeAll();
    });

    beforeEach(async () => {
      await helper.beforeEach();
    });

    afterEach(async () => {
      await helper.afterEach();
    });

    afterAll(async () => {
      await helper.afterAll();
    });

    defineTests();
  });

  function defineTests() {
    // The positioning tests that were here, which were a subset of the
    // official test suite, are now measured in the DOM instead, by
    // ui_text_displayer_positioning_integration.js:
    // https://github.com/web-platform-tests/wpt/tree/master/webvtt/rendering/cues-with-video/processing-model
    // These tests cover what can only be seen, like styles.

    it('bold long', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000 align:start\n',
        '<b>This is a test subtitle that most likely will span over several ',
        'rows since it is a pretty long cue with a lot of text.</b>\n',
      ].join(''));

      await helper.checkScreenshot('bold-long');
    });

    it('italic long', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000 align:start\n',
        '<i>This is a test subtitle that most likely will span over several ',
        'rows since it is a pretty long cue with a lot of text.</i>\n',
      ].join(''));

      await helper.checkScreenshot('italic-long');
    });

    it('underline long', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000 align:start\n',
        '<u>This is a test subtitle that most likely will span over several ',
        'rows since it is a pretty long cue with a lot of text.</u>\n',
      ].join(''));

      await helper.checkScreenshot('underline-long');
    });

    it('escaped entities', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000\n',
        'Here are the escaped entities: &amp; &lt; &gt; &lrm; &rlm; &nbsp;\n',
      ].join(''));

      await helper.checkScreenshot('escaped-entities');
    });

    it('white spaces', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000\n',
        // eslint-disable-next-line @stylistic/no-tabs
        'A A  A   A	A		A\n',
      ].join(''));

      await helper.checkScreenshot('white-spaces');
    });

    it('embedded styles', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        'STYLE\n',
        '*|*::cue(b) {\n',
        '  background: blue;\n',
        '}\n',
        '|*::cue(i) {\n',
        '  color: blue;\n',
        '}\n',
        '::cue(i) {\n',
        '  background: white;\n',
        '}\n',
        '*::cue(b) {\n',
        '  color: white;\n',
        '}\n',
        '::cue {\n',
        '  font-size: 30px;\n',
        '}\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000\n',
        'This <i>is</i> a <b>test</b> subtitle\n',
      ].join(''));

      await helper.checkScreenshot('embedded-styles');
    });

    it('voices', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000\n',
        'This is a <v foo>test subtitle</v>, <v bar>test subtitle</v>\n',
      ].join(''));

      await helper.checkScreenshot('voices');
    });

    it('voices with styles', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        'STYLE\n',
        '::cue(v[voice=foo]) {\n',
        '  background: blue;\n',
        '}\n',
        '::cue(v[voice=bar]) {\n',
        '  background: red;\n',
        '}\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000\n',
        'This is a <v foo>test subtitle</v>, <v bar>test subtitle</v>\n',
      ].join(''));

      await helper.checkScreenshot('voices-with-styles');
    });

    it('classes', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000\n',
        'This is a <c.foo>test subtitle</c>, <c.bar>test subtitle</c>\n',
      ].join(''));

      await helper.checkScreenshot('classes');
    });

    it('classes with styles', async () => {
      parseAndDisplay([
        'WEBVTT\n',
        '\n',
        'STYLE\n',
        '::cue(.foo) {\n',
        '  background: blue;\n',
        '}\n',
        '::cue(.bar) {\n',
        '  background: red;\n',
        '}\n',
        '\n',
        '00:00:00.000 --> 00:00:05.000\n',
        'This is a <c.foo>test subtitle</c>, <c.bar>test subtitle</c>\n',
      ].join(''));

      await helper.checkScreenshot('classes-with-styles');
    });
  }

  /** @param {string} text */
  function parseAndDisplay(text) {
    const data =
        shaka.util.BufferUtils.toUint8(shaka.util.StringUtils.toUTF8(text));
    const time = {
      periodStart: 0,
      segmentStart: 0,
      segmentEnd: 100,
      vttOffset: 0,
      isMpegTs: false,
    };
    const textParser = new shaka.text.VttTextParser();
    const cues = textParser.parseMedia(data, time, null, []);
    helper.textDisplayer.append(cues);
  }
});
