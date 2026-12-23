# Strava hand-off – PRD

Dec 22, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md) and the [Ride image PRD](FR-18%20Ride%20image%20PRD.md). Requirement IDs continue the numbering (FR-19, after FR-18 in the Ride image PRD).

**Status: implemented (FR-19.1 to FR-19.10). The manual tests on Chrome and Android are still to do.**

## Overview

A ride ends with a `.fit` file and, for a route or workout ride, a picture card. The rider puts both on Strava by hand: upload the file at strava.com/upload, retype a description, then attach the picture. This feature makes that hand-off short without any Strava account link, app registration, or network request from our app.

The post-ride dialog gets a **Strava** block with:

- **Download .fit and open Strava**: one click downloads the file and opens Strava's upload page in a new tab.
- **Copy description**: puts a ready-made text on the clipboard, to paste into Strava's description field.
- A three-line hint of what to do next, including adding the picture (Download PNG, or Share on a phone).

A direct upload through the Strava API was designed and dropped for now: it needs every rider to register their own Strava app, needs a paid Strava account, and still cannot attach the picture. The findings and the design are kept under Future work.

Goals:

- From Stop to a finished Strava activity in a few clicks, with the file chosen in the browser's file dialog and the description pasted.
- No account, no secret, no Strava network call from the app. Nothing is sent anywhere by the app.
- Works the same for every rider, with no setup.

## Scope and non-goals

In scope:

- The Strava block in the post-ride dialog and in the history dialog
- The description text, built from the ride
- Hints and a note in the user guide

Out of scope:

- OAuth, tokens, or any Strava API call (see Future work)
- Uploading the picture. Strava's public API has no photo upload (see Background).
- Filling in Strava's upload form for the rider. Strava's page has no way to take a file or fields from a link, and driving a page of another site from ours is not possible from a browser and not allowed by Strava's terms.
- Strava logos or Strava's connect button graphic (see Brand)

## Background: what Strava allows (checked Dec 22, 2026)

- **No photo upload.** The public API has `POST /uploads` and `GET /uploads/{id}` only. Strava lists an `upload_media` endpoint on its [rate-limit page](https://developers.strava.com/docs/rate-limits/), but it is not public. A [community thread](https://communityhub.strava.com/developers-api-7/how-to-upload-a-photo-to-an-activity-13044) from April 2026 says it is for partners such as Zwift and Rouvy. The activity description is plain text, so an image link would not show the picture.
- **No pre-filled upload.** Strava's help documents the file upload at `strava.com/upload/select`, on the website. No page address or parameter takes a file, a name, or a description. The help does not describe a file upload in the phone app.
- **Brand guidelines** ([developers.strava.com/guidelines](https://developers.strava.com/guidelines/), revised Sep 29, 2025) apply to apps that use Strava's API or logos. This feature uses neither, and only names Strava in plain text, which the guidelines allow. If the app says it works with Strava, the words must be "Compatible with Strava" or "Powered by Strava", and the name must never be part of the app's name.

## Design

### The Strava block

In the post-ride dialog, between the figures and **Close**, and in the dialog from the history:

> **Strava**
> [Download .fit and open Strava] [Copy description]
> 1. Choose the downloaded file on Strava's upload page and paste the description.
> 2. Save the activity on Strava.
> 3. Add the picture: Download PNG and attach it on Strava, or Share it on a phone.

Step 3 appears only for a ride that has a card. The **Download .fit only**, **Download PNG**, and **Share** buttons sit beside it, so a rider who prefers to do each step alone still can.

**Download .fit and open Strava** does two things on one click, named in its label: it downloads the file exactly as **Download .fit** does, and it opens `https://www.strava.com/upload/select` in a new tab (`noopener`, no referrer). The app sends nothing to Strava; the rider's browser simply goes there. If the browser blocks the new tab, the dialog shows the address as a link.

**Copy description** writes the description to the clipboard and changes its label to "Copied" for two seconds. If the browser refuses (no permission, no secure context), the text appears in a selectable box instead.

### The description

Plain text of at most two lines:

- Line 1, only for a test with a result: the result line the card uses, for example "Estimated FTP 232 W".
- Line 2: the figures, in the order of the ride card, as `Label value` joined by ` · `, for example "Distance 31.4 km · Time 1:02:10 · Ascent 612 m · Avg power 214 W · NP 231 W · Avg HR 148".

A free ride has no card but gets the same line from a short list: time, distance, average power, normalized power, average heart rate. A figure with no value is left out, as on the card. A route ridden at less than 100 % difficulty adds "Difficulty 80 %". The text has no FTP value apart from a test result, no rider name, and no location (the same rule as the card, FR-18.11). If there is nothing to say (a ride under 60 s with no power), the button is not shown.

The name of the activity is not copied. Strava names the new activity itself and the rider can edit it there.

### Where it must not go wrong

- The block makes no network request. The only things that leave the page are the file download and the new tab, both from the rider's click.
- While a ride is running or paused, the dialog is not open, so the new tab cannot interrupt a ride. The new tab never replaces the app's own tab.
- An app update (see CLAUDE.md) still waits for a closed dialog and no ride.

### Brand

The two buttons are plain text. The app shows no Strava logo. Text that refers to Strava is factual ("open Strava's upload page"). The README and guide say "Compatible with Strava" where they state that it works with it.

## Functional requirements

1. **FR-19.1** The post-ride dialog and the history dialog show a **Strava** block with **Download .fit and open Strava**, **Copy description**, and a hint of the steps. It is shown for every ride the dialog offers a `.fit` for, except an interrupted ride exported from the recovery dialog.
2. **FR-19.2** **Download .fit and open Strava** downloads the same file as **Download .fit** and opens `https://www.strava.com/upload/select` in a new tab with `noopener`. Its label says both. If the tab is blocked, the dialog shows the address as a link.
3. **FR-19.3** **Copy description** puts the description on the clipboard. If that fails, the description is shown in a selectable box.
4. **FR-19.4** The description follows the rules above: an optional result line, then the figures of the ride card in its order, or the free-ride list. A figure with no value is left out, and a ride with nothing to describe has no **Copy description** button.
5. **FR-19.5** The description contains no rider name and no FTP value other than a test result, and no location. It has no more than two lines.
6. **FR-19.6** The hint lists the steps in the order Strava needs them. The step about the picture appears only for a ride with a card, and names **Download PNG** and, where the browser can share files, **Share**.
7. **FR-19.7** The block makes no network request of its own. Nothing is downloaded or opened without the rider's click.
8. **FR-19.8** **Download .fit and open Strava** is the dialog's one primary button. **Download .fit only** (the same download, without opening Strava), **Download PNG**, **Share**, and **Close** are secondary.
9. **FR-19.9** The user guide has a section on the hand-off, with the steps and the Strava help page for file upload. The README and the user guide say "Compatible with Strava" where they state compatibility, and the step in the guide that says "Upload the `.fit` at strava.com/upload" refers to the new button.
10. **FR-19.10** Works with virtual and physical gears, a route, a workout, or a free ride, and with the mock trainer.

## Non-functional requirements

- No new dependency and no network use. The description comes from the recorded ride.
- The description builder is separate from the dialog, takes a ride, and returns a string. It is covered by unit tests, and it shares the figures code of the ride card, so the two cannot disagree.
- The dialog stays usable on a phone: the block's buttons wrap and the hint is short.

## Test plan

Automated:

1. A route ride, a workout ride, a test ride with a result, and a free ride each give the expected one- or two-line text, with the figures in the card's order.
2. A figure with no value (no heart-rate strap, under 30 s of power, no FTP for TSS) is left out and leaves no empty separator.
3. A route at 80 % difficulty adds "Difficulty 80 %", and a route at 100 % does not.
4. The text has no FTP value in a ride without a test result, and no rider name.
5. A ride with nothing to describe gives no text and no button.
6. **Download .fit and open Strava** calls the same download as **Download .fit** with the same bytes, then opens the Strava address with `noopener`, and calls no `fetch` (checked with a spy).
7. A refused clipboard write shows the text in a box.
8. The step about the picture appears only for a ride with a card.

Manual:

1. On Chrome on Linux: ride in mock mode, stop, press **Download .fit and open Strava**, choose the file on Strava's page, paste the description, and save. Check the activity: moving time, power, the pasted text.
2. Check whether Strava takes any name from the file, and what it calls the activity. If it takes none, decide whether the app should put one in the `.fit` (see Open questions).
3. On Chrome on Android: open the dialog and press **Download .fit and open Strava**. Note whether Strava's upload page can take a file on a phone. If it cannot, decide whether the button is shown there (see Open questions).
4. On Android: press **Share** for a card, and check that the Strava app offers to add the picture to an activity, or to make a post. Write down which one.
5. Check the block with the browser's popup blocker on and with the clipboard denied.
6. Check that the block never appears over a running ride (the dialog opens only after Stop or from the history).

## Open questions and future work

Open questions:

- **Phones.** Strava's help describes the file upload on the website. If its page cannot take a file on Android, the button should be shown only where it works, and Android riders need another route (the Strava app imports from the activity recorder only, as far as is known).
- **Activity name.** A FIT file may carry a name (the session's `sport_profile_name`), and Strava may or may not use it. The manual test finds out. If it does, the app could put the route or workout name in the file.
- **Copy the picture too?** On a desktop the Clipboard API can hold an image, so a **Copy picture** button could replace Download PNG for pasting into a browser form. Strava's photo picker takes files, not pasted images, so it is not planned.

Future work, in the order I would try it:

1. **Ask Strava** (developers@strava.com) before building anything below: is a rider allowed to register an app for personal use of an open-source tool, and can the app have `upload_media` access for the card?
2. **Direct upload through the API, one Strava app per rider.** Each rider registers their own Strava app (a subscription is needed, and a new app starts in single-player mode, so it serves only its owner), pastes the client ID and secret into the settings, and connects with OAuth (`activity:write`). The app then uploads the `.fit` with `POST /uploads` and polls `GET /uploads/{id}`. A browser can do this with no server of ours: on Dec 22, 2026 a preflight test showed that `strava.com/oauth/token`, `/api/v3/uploads`, `/uploads/{id}` and `/athlete` answer with `access-control-allow-origin: *` and allow the `authorization` header. An authenticated upload is still untested. It would need: a settings section, token storage and refresh (access tokens last six hours, and each refresh returns a new refresh token), a guide on creating the Strava app, duplicate handling (Strava's error names the existing activity), a record of uploaded rides, and an "On Strava" link that reads exactly **View on Strava**. The calls that need the client secret should live in one module, so the next option can replace it. It saves one click and does not attach the picture, so it is worth building only if riders ask for it.
3. **A shared Strava app and a token service.** One click to connect, with no setup for the rider, but the token service (a small serverless function holding the shared client secret) is a server to run, and Strava allows 10 athletes until it has reviewed the app. Strava's API Policy (updated Jun 1, 2026, section 5.16) forbids "pass-through proxies" that re-expose the API, and sharing credentials across users, so Strava should confirm that a service that only exchanges and refreshes tokens, and never carries ride data, is acceptable.
4. **Photos.** Only if Strava grants access to the media endpoint, or opens it. Until then the picture stays a manual step.
5. **Other services**, such as intervals.icu (a personal API key, no app registration), could take the `.fit` the same way. They do not solve the photo.
6. **Ruled out:** driving strava.com's own upload page from ours or from a browser extension. It cannot be done from a web page, and it goes against Strava's terms.
