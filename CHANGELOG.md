# Changelog

## 1.0.0

First public release of RedAmp for Windows.

- Portable unsigned executable. There is no installer. Current Windows 10 and Windows 11 systems already include the Microsoft Edge WebView2 Runtime RedAmp needs.
- YouTube Music, with on-device sound shaping: a 10-band graphic EQ, sub-bass, stereo width, reverb, balance, and the Sound Enhancer. RedAmp shapes the sound on your PC. It does not raise YouTube's bitrate.
- Visualizers, a video pane that keeps the real YouTube player on screen, and a mini player that switches through the phoenix logo.
- Ads are never skipped, hidden, muted, sped up, or blocked. Sound shaping steps aside during an ad, and the ad follows the volume you set.
- Sign-in stays on YouTube's own page. RedAmp keeps those cookies and its own settings, clears the rest of the web profile when it opens and when it closes, and sends nothing to its authors.
- Remove my data signs you out and deletes the saved settings, the web profile, the window position, the Start Menu shortcut, and the app identity key.
- MIT license. Questions: orion@orionanchor.com.

## 0.9.7

- Copyright and the contact address are Orion Anchor, orion@orionanchor.com. The portable exe is unsigned and has no installer.
- Remove my data, on the About card, signs you out and deletes the saved settings, the web profile (including cookies), the window geometry, and the icons in the data folder. The shipping build also removes the Start Menu shortcut and the AppUserModelId key. RedAmp then closes without saving settings or scrubbing on the way out.
- The mini-player switch shows the crimson smoke, ember, lightning, and sparks once those sprites have been painted and presented. The logo is the 1024-pixel phoenix, kept within its crisp size. If the first switch happens before that is ready, the logo and the red glow play instead, and later switches use the smoke.
- The visible parts of the switch no longer restyle the whole YouTube page or rebuild compositor layers. The resize still happens only while the window is covered and cloaked.
- After the switch, including a failed or reduced-motion switch, the cover and the smoke overlay ignore the pointer so drag, the mini logo, and the window buttons work.

## 0.9.6

- Switching the mini player and the full window takes about a second. The current player shrinks into the logo while the window is still on screen, the resize happens under that cover, and the other player extends back out. The in-page smoke and lightning play when those sprites are already warm.
- The web profile is scrubbed at launch and again on close, after the WebView2 browser process exits. Sign-in cookies and settings stay. Ad and tracker cookies are removed from the cookie store.
- Recent searches are kept in memory for the session only. They are not written to settings.json or localStorage.

## 0.9.5

- The window stays hidden until the intro has painted the logo, so startup no longer flashes a dark box.
- The mini-player switch cloaks the window, resizes once, then reveals in the page. Drag, minimize, maximize, close, and the mini switch stay on the event loop the whole time.

## 0.9.4

- The opening animation stays on the compositor, so the main thread can finish booting without stuttering it.
- Switching the mini player and the full window shrinks the current view into the logo and extends the next one out of it. The native window resizes while it is cloaked, so the frame does not visibly grow or shrink.

## 0.9.3

- The mini player logo is a button again. It returns to the full player and does not drag the window. Only a 16 px strip at the top of the mini player moves the window.
- The mini and full-window switch is a slower crimson smoke, lightning, and phoenix logo, still drawn with compositor transforms.
- At each start, RedAmp keeps the YouTube sign-in cookies and its own settings, and clears the rest of the web profile. Settings live in settings.json beside the window geometry.
- If YouTube Music cannot load, a Retry and Quit page is shown. If the WebView2 Runtime is missing, a dialog explains where to get it.
- Sign-in links stay in the main window. Ads follow the volume and mute you set.

## 0.9.2

- Switching between the full window and the mini player grows the phoenix logo in red smoke and lightning. The window resizes around that center while the cover is up.
- The mini player has a taller grip along the top. The title and the empty space around the art move the window.

## 0.9.1

- Mini visualizer names and the other chrome strings use real characters. A double-encoded label was showing mojibake next to the mode name.
- Switching mini and full window is covered by the phoenix logo, so the resize stays hidden.
- The bottom-bar visualizer reads the same live audio tap as the other meters and keeps drawing across track changes.
- The video pane is positioned when its box or the player actually changes, instead of on a timer.

## 0.9.0

- Always-visible YouTube video pane in the normal window, the mini player, and fullscreen visualizer.
- Third-party notices, a privacy note, and repo hygiene. iOS is unchanged.

## 0.8.2

- Account controls removed. Sign in and sign out use YouTube's own controls on the real page.
- New "Switch to YouTube to sign in" button. It opens that page the same way Show YouTube does.

## 0.8.1

- Sign out and guest mode. The account button opens a menu with Sign out, Use without an account, and Show YouTube. Signed out, it offers Sign in with Google and Continue as guest.
- Sign-in no longer uses `passive=true`, which skipped the Google form. Library pages say sign in to see your library, and the rest of the player works as a guest.
- Sign-in popups for the known Google and YouTube hosts stay in the app.

## 0.8.0

- Ad-friendly playback: shows the real YouTube player during ads and bypasses effects until the ad ends.
- Show YouTube button (Ctrl+Y on Windows) to open the real page any time.
- Honest naming: Sound Enhancer. RedAmp shapes sound on the device and does not raise YouTube's bitrate.
- MIT license and a not-affiliated note.
- CI builds run only when started manually.

## 0.7.2

- Previous release.
