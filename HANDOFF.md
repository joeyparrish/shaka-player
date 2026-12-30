# Handoff: text layout tests that measure, rather than compare screenshots

> **Temporary.** This file only carries work from one agent to another. Delete
> it before anything from this branch goes up for review.

This branch, `measurement-tests`, was written outside the lab, against the lab's
Selenium grid through an SSH tunnel.  The tunnel was too unreliable, so the
work moves inside the lab.  The last three commits haven't run anywhere yet.
Your first job is to verify them, then carry on.

Joey (joeyparrish) owns this work.  Ask him when something here is unclear,
wrong, or needs a decision.

## The goal

Shaka's text layout tests used to take screenshots and compare them, by diff
and SSIM, to about a thousand reference PNGs for ten browser and OS
combinations.  They were fragile, only ran where WebDriver could take
screenshots, and failed with a similarity score instead of a reason.

The replacement **measures** where text was laid out, and asserts on it, for
example: "left edge of cue box: expected 0 to be close to 128 ± 5".  The same
test cases run through several **drivers**, which display the text and
measure it in their own ways:

1. **UI, measured in the DOM.** Done, and verified in the lab before the last
   rebase (see below).  Runs on every browser, including Cast and other CE
   devices that can't take screenshots.
2. **UI, measured in screenshots.** Written, not yet run.  The text and its
   background are painted in one color, Karma takes a screenshot, and finds the
   areas painted in that color.  No reference images.
3. **Native (`VTTCue`), measured in screenshots.** Not written.  This is how
   native rendering keeps test coverage, since its cues are drawn in the media
   element's user-agent shadow root, which page script can't reach.  The other
   maintainers don't want the native screenshot tests gone without a
   replacement.

Joey's decisions, which shape all of this:

- **Follow the WebVTT spec**, with one exception: a region is `lines` times the
  height of the line Shaka actually draws, not the spec's `lines` × 6vh.  Users
  can scale the font, and vh units don't work when the video container isn't
  the viewport.  The tests expect Shaka's behavior and say why.
- **Timing and dedupe tests stay DOM-only.**  Which cues are shown is up to
  the displayer, not the browser.  Line breaks go through every driver.
- **Don't skip tests by supposition.**  Run every driver, look at the failures
  class by class, and decide with Joey what to skip, fix, or change.  He wants
  to see the failing images.
- **Larger images and larger text are better.**  The 320×180 references were
  small to keep git history small, which made them less stable.  Nothing is
  committed now, so the container is as large as fits in the viewport, and the
  font scales with it.
- **Diff and SSIM are gone**, and every remaining reference-image test is
  disabled until it's rebuilt on scanning: styles, colors, voices, classes,
  bitmap cues, and nested cue backgrounds.  Rebuild them larger.
- **Move everything to this system where possible.**

## Working agreements

- Read `AGENTS.md` (this repo) and `AGENT-ATTRIBUTION.md`.
- Commit locally.  Joey pushes and opens PRs.
- Conventional Commits with scopes, for example `test(Text): …`.  Small WIP
  commits are fine.  They'll be squashed and split into PRs later.
- `python3 build/check.py` must pass before each commit.  Use `--force` after
  edits: its lint stamp sometimes skips changed files.  `--fix` fixes
  indentation, but leaves comments and continuation lines it doesn't
  understand, and lines it pushes past 80 columns.
- Explain each command before running it, and don't chain commands with `&&`.
- Redirect long test runs to a log file and read the summary afterwards.
- **Limit lab runs with `--filter`**, so the hardware isn't tied up for long.
  All browsers at once is fine.

## Branch contents

Based on `upstream/main` at `0dd0099c8`.  Oldest first:

| Commit | What | Verified? |
|---|---|---|
| `test(Text): Measure text layout in the DOM instead of in screenshots` | DOM measurement, positioning and layout suites, 26 assets, `toBeNear` matcher.  Deletes the UI screenshot cases it replaces, and disables native screenshot tests. | Yes, all 17 enabled lab browsers |
| `TODOs` | Joey's TODO comments | n/a |
| `test: Maximize lab browser windows before tests run` | `/screenshot/maximize` in `karma.conf.js`, called from `boot.js`.  Also the quarantined `SizeProbe` (see below). | Partly: see "The stalls" |
| `test(Text): Run layout tests through interchangeable drivers` | Tests are now defined once and run per driver.  The harness can fit the container to the viewport. | **No** |
| `test: Remove screenshot comparison, and disable the tests using it` | No more diff, SSIM, or `/screenshot/diff`.  `Cue layout` and `WebVTT layout` are disabled. | **No** |
| `test(Text): Measure text layout in screenshots, by scanning for a color` | `/screenshot/measure` in `karma.conf.js`, and `ScreenshotTextLayoutHarness` | **No** |

### Where things are

- `test/test/util/text_layout_measurement.js`: DOM measurement.
  - `collectLayoutBoxes_()` descends through zero-area wrappers to the boxes
    that take up space.
  - The text rect is the union of each word's rects, which avoids LayoutNG
    counting the trailing whitespace at soft wraps.
  - The line height is measured with zero-size probes.
  - `waitForStableLayout()` waits until two measurements 0.5s apart match.
- `test/test/util/text_layout_harness.js`:
  - `TextLayoutHarness`, the DOM driver.  It sets up `UITextDisplayer` in a
    16:9 container (1280×720 by default), parses real VTT or TTML with Shaka's
    parsers, and measures the result.
  - `ScreenshotTextLayoutHarness`, the screenshot driver.  It's in the same
    file because test utilities load alphabetically, and a subclass in another
    file could load before its base.
- `test/text/ui_text_displayer_positioning_integration.js`: `Text
  positioning`, 49 cases per driver.
- `test/text/ui_text_displayer_layout_integration.js`: `Text layout`, 2
  timing cases (DOM only) plus 4 line-break cases per driver.
- `test/test/assets/text-positioning/`: 16 WebVTT and 10 TTML files, each
  written for one positioning rule.  Joey wrote them.
- `karma.conf.js`: `WebDriverScreenshotMiddlewareFactory` serves
  `/screenshot/isSupported`, `/screenshot/maximize`, and `/screenshot/measure`.
- `test/test/util/layout_tests.js`: the old screenshot harness, which only
  the disabled tests still use.  `checkScreenshot()` now just fails.

### How a driver plugs in

Each suite has a `useDriver(createDriver)` that sets the shared `driver`,
`WIDTH`, `HEIGHT`, and `TOLERANCE` in `beforeAll`, and a `defineTests()` that
holds the cases.  Each driver gets a `describe()` calling both, for example:

```js
filterDescribe('UI, measured in screenshots',
    shaka.test.TextLayoutTests.supported, () => {
      useDriver(() => new shaka.test.ScreenshotTextLayoutHarness());
      defineTests();
    });
```

All drivers report the same `TextLayoutMeasurement.Layout`:
`{width, height, boxes: [{text, rect, textRect, lineHeight, lineCount}]}`, in
CSS pixels relative to the container.  Drivers that can't read text set
`measuresText = false`, and the tests skip text assertions (`expectText()`,
`findText()`) for them.  Box assertions are not gated: they run against
whatever the driver measured, and their failures are to be triaged.

### The screenshot driver

- **Size:** `fitToViewport` makes the container the largest 16:9 area in the
  viewport.  The cue font is scaled from the UI's 20px at 720p.  The
  tolerance is 5px at 720p, scaled up for larger containers but never down.
- **Color:** `config.fontColor` and `config.backgroundColor` of the displayer
  are both `#ff00ff`.  With a customized background, Shaka paints it only
  behind the text, so each line is a solid band.  Each channel may be off by
  up to 64.
- **Capture:** `/screenshot/measure` first tries W3C Take Element Screenshot
  (find `#shaka-text-layout-test`, then `GET /element/:id/screenshot`, through
  `wd`'s `_jsonWireCall`).  If that fails, or the capture doesn't have the
  container's shape, it crops a screenshot of the viewport, scaled by width
  only.  The result says which `method` worked, and why the others failed.
  The browser logs this once.
- **Scan:** finds connected areas of the color (8-connected, at least 4
  pixels), and converts them to CSS pixels.  It was tested in Node on a
  synthetic image, but not on real screenshots.
- **Boxes:** the client groups areas closer than half the thickness of the
  thinner one.  Each group is a box, its areas are its lines, and its rect and
  textRect are their union.  The line height is the average distance between
  line starts, or, for a single line, the default line height measured in
  `beforeAll` from a two-line cue.  Boxes are sorted in reading order.
- **Saved images:** each capture is written to
  `test/test/assets/screenshots/<browser>-<platform>/<spec name>.png-new`.
  These files are ignored by git, and CI already uploads them as artifacts.
  They are not references.
- **Waiting:** first for the DOM to settle (UI only), then the screenshot.

## Expected limitations of the screenshot driver

Confirm or refute these in the lab before deciding anything:

- **Box vs. painted area.**  The DOM driver's `rect` is the cue box or TTML
  region, but screenshots only see the painted text.  Expect failures where
  tests assert on box edges that the text doesn't reach: region extents, full
  width boxes, and TTML alignment within regions, which compares text to its
  region.
- **Stacked cues merge.**  Two cues stacked against each other look like two
  lines of one box.  "stacks two cues showing at the same time" should fail
  on the number of boxes.
- **Lines without gaps merge.**  If a cue's line height is no larger than its
  font's content area (for example `line-height: normal`, maybe in TTML),
  adjacent lines' backgrounds touch, and count as one line.
- **The default line height** is measured for WebVTT's default font.  Single
  line boxes in another font size get the wrong line height.
- **DOM line boxes vs. painted bands.**  The DOM text rect is the inline
  content area, which is what's painted, so the two should agree.  The line
  box's half-leading isn't painted.

## Lab facts gathered so far

### Viewports

Before maximizing (CSS pixels):

| Browser | Viewport | Notes |
|---|---|---|
| ChromeAndroid | 411×777 | DPR 2.625.  The capture was 1080×2251, and its scale looked wrong: the page ended partway down.  Measure exactly. |
| Safari | 800×540 | |
| Edge (Windows) | 980×609 | |
| ChromeWindows | 988×597 | |
| EdgeLinux | 1042×873 | |
| ChromeLinux | 1050×861 | |
| FirefoxLinux | 1152×836 | |
| EdgeMac | 1192×795 | |
| ChromeMac | 1200×773 | |
| FirefoxMac | 1280×788 | |
| FirefoxWindows | 1366×683 | |
| OperaWindows / OperaMac | 824×477 / 1380×632 | |
| Tizen | 1920×1080 | no screenshots |
| Chromecast3rdGen | 1280×720 | no screenshots |
| ChromecastGTV / ChromecastStreamer | about 961×540 | DPR 1.33 or 2; no screenshots |

After the W3C set-rect in `/screenshot/maximize`:

| Browser | Viewport |
|---|---|
| Safari | 1920×854 |
| ChromeMac | 1920×817 |
| EdgeMac | 1912×839 |
| FirefoxMac | 1920×885 |
| OperaMac | 1860×872 |
| ChromeLinux | 1279×880 |
| EdgeLinux | 1271×892 |
| FirefoxLinux | 1280×939 |
| ChromeWindows | 1024×625 |
| Edge (Windows) | 1000×629 |
| OperaWindows | 972×685 |
| FirefoxWindows | 1366×683 (unchanged) |

- Screenshots capture exactly the viewport, at device pixel resolution.
- The **Windows** Selenium nodes run as a WinSW service in Session 0, whose
  virtual desktop is a fixed 1024×768.  Firefox's 1366×768 is probably its
  own fallback (unverified).  Fixing that, with an interactive session or a
  virtual display, is separate infrastructure work.  Fitting the container
  to the viewport gives about 1000×560 there, which is enough for now.
- **Opera** is excluded by `/screenshot/isSupported` only because it had no
  reference images.  That reason is gone, so it could be included.
- **CE devices** (Cast, Tizen) can't take screenshots, through
  `generic-webdriver-server`, but run the DOM driver.  They can't be resized,
  so `/screenshot/maximize` skips anything that isn't a desktop browser.

### The stalls

The last two probe runs through the tunnel stalled for most browsers:

- "no message in 300000 ms" and "transport close"
- Selenium "Session not available" and `CLIENT_STOPPED_SESSION`

Only Edge ×3 and ChromeLinux reported.  The probe took no screenshots in the
last run, so screenshots weren't the cause.  Joey's call: assume it was the
tunnel, keep maximizing on (no flag), and verify by running inside the lab.
If it still happens inside, test whether maximizing is the cause.

### The size probe (temporary!)

`test/text/zz_size_probe_unit.js` (`describe('SizeProbe')`) is a
`quarantinedIt` that fails on purpose with a JSON report of the window,
screen, and viewport sizes, the DPR, and the result of the maximize.  It only
runs with `--quarantined`.  **It is temporary: delete it before review.**
Don't take it as a permanent test.

## What to do next

1. **Control:** `--filter StringUtils` on all browsers, to check the lab
   itself.
2. **Probe:** `--quarantined --filter SizeProbe`, to confirm the maximize
   results and that nothing stalls.
3. **DOM driver**, which should pass everywhere, as before the refactor:
   `--filter "^Text (positioning|layout) .*measured in the DOM"`, then
   `--filter "^Text layout timing"`.  Any difference from before is a
   regression in the refactor.
4. **Screenshot driver:** `--filter "measured in screenshots"`.  Look at the
   images and the "Screenshots taken by" warnings.
   - Check that the captures show the container, at the expected scale, with
     magenta text.  Especially on ChromeAndroid.
   - Compare the numbers with the DOM driver's, case by case.  Sort the
     failures into classes (see the limitations above), and triage them with
     Joey.  Fix the driver where it's wrong.  Change or gate assertions only
     with his agreement.
5. **Native driver:** `NativeTextDisplayer` with a `<video>` playing
   `test/test/assets/green-pixel.mp4`, sized like the UI container.  Paint the
   cues with a `video::cue { color: …; background-color: … }` style rule.
   - The old `NativeTextLayoutTests` in `layout_tests.js` shows how to get
     cues showing: play a little after appending, then seek and play at rate
     0.  Its `supported()` skips VMs.
   - Waiting has to be screenshot-based, since there's no DOM to watch: for
     example, until two scans match.
   - Expect more failures, since `VTTCue` maps the spec loosely everywhere.
     Joey: the UI doesn't need to match Shaka's own translation into
     `VTTCue`.  Triage with him by class.
6. **Rebuild the disabled styling tests** (`Cue layout`, `WebVTT layout`) on
   scanning, at a larger size: colors, backgrounds, voices, classes, bitmap
   cues, nested backgrounds.
7. **Clean up**, once nothing uses them: the reference PNGs in
   `test/test/assets/screenshots/`, `build/updateScreenshots.py`,
   `.github/workflows/update-screenshots.yaml`, the `.png-diff` patterns in
   the workflows, the `ssim.js` dev dependency, the old harness in
   `layout_tests.js`, the probe, and this file.

Joey decides how to split the result into PRs.

## Later, and separate

- Remove the moved tests from `cast-web-receiver-sdk-tests`, keeping a small
  smoke set there, once this lands.  That repo isn't in the lab, and isn't
  needed: everything from it has been ported.
- Karma has no gzip, which hurt over the tunnel.  A `beforeMiddleware` with
  zlib could add it.
- Give the Windows Selenium nodes a real screen size.

## History, for context

- Already merged upstream:
  - The UI's `inset` fix, with a stylelint ban and a mixin.
  - WebVTT line numbers.
  - WebVTT size and position.
- The tests were first written against real Cast receivers in
  `cast-web-receiver-sdk-tests`, at 720p with a 5px tolerance.
- Chrome versions on Cast devices:

  | Device | Chrome |
  |---|---|
  | Chromecast 1st gen | 70 |
  | Chromecast 2nd gen and Ultra | 90 |
  | Pixel Tablet | 92 |
  | Chromecast with Google TV | 138 |

- Old Chrome (90 and below) counts the space at a soft wrap toward line
  alignment with `white-space: pre-wrap`.  Shaka uses `pre-line` where it
  can for that reason.
- One of three recent positioning bugs was in TTML region parsing, not the
  displayer.  That's why the tests feed real text through the parsers rather
  than building cues by hand.
- Glitches seen in the lab: ChromeLinux once failed to load `less.js`, which a
  re-run fixed, and the Chromecast 3rd Gen once got stuck until it was
  rebooted.
