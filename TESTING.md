# Device tests

The evals run the check logic offline without a browser (see README > Evals). These tests cover what they
can't: real browsers, real cameras, the installed app, and the in-browser MediaPipe build. Use your own face, or
a willing adult's with their consent, and do not commit any of the photos.

Serve the branch over HTTPS, or `http://127.0.0.1` on a laptop; phones need HTTPS for the camera. Note the
browser and OS version, the result (pass / fail / note) and a screenshot of any failure. Leave the face out of
the screenshot where you can.

## 1. iPhone, Safari

1. Open the page. Expect no console errors (Mac Safari > Develop > [phone]), and in particular no CSP errors.
2. Press **Start camera** and allow it. Expect a mirrored live view with the outline, and these rows to change
   from "waiting":
   - Face checks: "loading", then "ready", within about 20 s on the first visit
   - Head size, Centring, Head tilt, Eyes
3. Try each case and check the row named:
   - fill the frame, then step back: Head size says too big, then too small
   - move half a frame sideways: Centring shows Fix
   - tilt your head about 15°: Head tilt shows Fix
   - close your eyes for 2 s: Eyes shows Fix
   - a second person in view: Face says more than one person
   - turn away: Face says none found
4. **Take photo** (3-second timer), then zoom and drag the crop. Expect the face rows to follow the crop.
5. **Make the 400 × 514 JPEG**, then **Download photo**. Expect a 400 × 514 JPEG in Files or Photos.
6. Load a photo from the library with **Choose photo**. Expect the same checks on the loaded photo.
7. With Web Inspector > Network open, use the page for 2 minutes. Expect only same-origin requests (the page,
   `vendor/…`), and none to `googleapis.com` or any other host.

## 2. Android, Chrome

1. Repeat steps 1–7 above. Use `chrome://inspect` from a desktop for the console and Network.
2. Open `chrome://inspect` > the page > Application > Service workers. Expect `sw.js` to be active, and the
   `idpb-v3` cache to hold the `vendor/mediapipe/*` files.
3. Note how often the face rows update on a slower phone. They update every 0.5 s at most; describe any lag.

## 3. Installed PWA (both phones)

1. Install it: Safari > Share > Add to Home Screen; Chrome > Install app.
2. Expect the icon and name to look right, and the app to open standalone (no address bar).
3. Open it once online and start the camera, so the model gets cached. Close it.
4. Turn on aeroplane mode and open it again. Expect the page, the camera and the face checks to work, and
   a JPEG to download.
5. Expect camera permission to persist or to be asked again in a clear way. Note which.

## 4. Things to watch on every device

- **The wording.** Do the check messages make sense to someone with no photo experience?
- **Glasses.** Do glasses or glare trip the Eyes check? (Glare itself is not checked; see README > Limits.)
- **Skin tones and lighting.** Do the light and exposure checks treat darker and lighter skin fairly? Note any
  case where a good photo gets a warning.
- **Squinting and half-closed eyes.** Do they show the Check warning? The evals don't cover this band.
- **Head position.** Does a head that is centred but too high or too low show the Centring Check warning?
- **The export summary.** Does it match what the live rows showed?

## 5. Layout and display settings

- **Narrow screens.** At 360 px wide, and on a folding phone's cover screen (about 260 px), expect no sideways
  scrolling, and every button and size option to be easy to tap.
- **The outline.** Is it easy to see against both a white wall and a dark room? Does it change shape when you
  pick another size?
- **Dark theme.** With the phone in dark mode, is every label and check row easy to read?
- **Reduce motion.** With animations turned off in the phone's settings, expect no animated scrolling.
- **Keyboard.** On a laptop, Tab through the page. Expect a visible focus ring on every control, including
  the size options and **Choose photo**.

Send results back with the commit hash you tested.
