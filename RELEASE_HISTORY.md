# Release history

Each heading is a MINOR version, which comes with a new feature (and its PRD in `specs/`). The version is MAJOR.MINOR.REVISION; the revision rises with every update, starts again at 0 with each new minor version, and is not listed here. See `CLAUDE.md` for the rules. Newest first.

## 0.22: Par and scores

- **About** now has its own item at the end of the menu, instead of a button in Settings.
- **Optional account (☰ → Account).** Sign in with a code sent by e-mail or with a passkey, and pick a display name. It does nothing yet: it is for global boards to come. Riding needs no account.
- The app has moved to **app.parborne.com**. What you saved at the old address does not follow by itself: import a backup of it (**☰ → Backup data**), install the app again, and choose your coach folder and trainer again.
- **Race against par (beta).** Once your threshold power is measured, **Race** lists eight courses, each with your **par**: the time you should need on it. Your score is how far under or over par you finish, so that it means the same for a strong and a weak rider.
- **Par rides with you** as a ghost, with the gap in seconds. You can have your best score ride beside it.
- **A board of your own races** on every race course, and your **race form** in the Power profile after three ranked races.
- A race ridden in one piece counts toward your threshold power at its own length, so every hard race makes the next par harder.
- With a threshold power you entered yourself, scores are marked unofficial.
- **New built-in routes:** NY Central Park, Porlock Toll Road, and Worthy Toll Road.
- The ride picture is set in the app’s own font, and its main figures stand on milestones like those of the app: distance and ascent on a route, duration and TSS on a workout, and the result after a test.
- When importing a backup, you can delete the rides, race times, and boards on the device, and keep only those of the file.
- **A simpler Power profile.** It shows your threshold power and W′, a **power curve** with your best efforts, and which of the two efforts of the measurement are done. A test of 3 or 12 minutes or a race fills each; the 7 minute effort and efforts typed in are gone, and **Measure again** starts over. Race form moved to **Race**.
- **Easier par on long courses.** Beyond 20 minutes, the power expected of you now falls further, closer to what riders really hold. A long race also counts for more toward your threshold power. Courses you finish in under 20 minutes keep their par.
- **A map of the race courses** (desktop and tablet): switch **Race** to **Map** to see every course with its name and the time you should need.
- **A long race course:** Kotor, 25 km and 1234 m of climbing, which takes about 100 minutes or more.
- Buttons have rounded corners again, to go with the milestone.
- In **Race**, the calibration races have their buttons on the right like the other races, and only the one to ride next stands out.
- **☰ → Backup data** saves all your data to one file and brings it in again, on this or another computer.
- **The app is now called Parborne**, with a milestone as its icon. Your rides, settings, and profile stay. The two coach skills are now `parborne-coach-folder` and `parborne-coach-links`.
- Races keep your power and heart rate for every second, on this device, so that they can go on the shared boards later.
- **Free rides get a picture too:** your power over time in the colours of your zones, with time and distance.
- The warm-up before a race now shows a graph of the suggested effort, with a short push before you ease off.

## 0.21: Rider ability

- **Threshold power** is now the one number for training and racing. It takes the place of FTP and critical power: your critical power (else your FTP) is taken over, and it sets workout targets, zones, route time estimates, and ride fields. Critical power is usually a few percent above FTP, so workouts may feel a little harder; lower the value in **☰ → Power profile** if they do.
- **Race (beta):** press **Start**, then **Race**, for two all-out races that measure your threshold power, a short one and a long one, each with a warm-up and pacing prompts. A test series effort you have already ridden counts as a race: with the 3 minute one you only ride the long race, and with the 12 minute one too you are measured at once.
- **Every ride can raise your threshold power.** A measured value cannot be edited, and it declines slowly when no hard effort confirms it for 90 days.
- A ride no longer asks you to set a higher FTP from your best 20 minutes: it raises your threshold power by itself. With none set, it still suggests one.
- Once your threshold power is measured, **Race** says that there is nothing you need to race, and folds the two calibration races away.
- The ride picture is now landscape, so that Strava’s website shows all of it instead of cutting off the top and bottom.
- The built-in "FTP test 20 min", "Critical power test", and "CP intervals" are now "Threshold test 20 min", "Threshold test series", and "Intervals above threshold".

## 0.20: Handlebar shifter

- **Shift with two buttons on the handlebars.** Build them from an Arduino-type board and connect it by USB, then press **Connect Shifter**. They work while another window has focus, and in an ERG step they raise and lower the target power. See the user guide for the wiring; a case to 3D-print comes with the source code. Needs Chrome or Chromium on a computer.
- **The app connects your trainer and heart-rate strap again at the next start**, where the browser allows it. In Chrome this takes a setting once; see the user guide.
- **New built-in routes:** Etna, Kotor, Lanzarote, Mt Blue Sky, Petersberg, and Puerto de la Ragua (from La Calahorra).
- **More built-in routes, most of them short:** Auckland, Cottonwood Canyon, Dutch Headwind Championships (short), Lima, Marburg, Montreal, Porto, Tokyo, and Zurich (short). Some come with a typical local wind.
- **The shifter is connected with its button only.** Reconnecting it by itself could leave it connected but not shifting.
- **Ride time estimates** in the route list are a little closer to the full calculation.
- **Every `.fit` file is now a virtual ride**, and the FIT sport type setting is gone. A route ridden below 100 % difficulty, or with a skip, is saved without positions, so Strava shows no map and matches no segments. Before, it was marked as indoor cycling, and removing the Indoor tag on Strava put it on the leaderboards; check the rides you have already uploaded that way.

## 0.19: Ride history

- **The history shows each ride as a card**, across the whole window, with its main figures and a graph of your power: over the plan for a workout, over the elevation for a route, and coloured by zone for a free ride.
- **30 rides are kept** instead of 10. The app also asks the browser not to discard its data.
- **Delete a ride:** open its card and press **Delete ride**.

## 0.18: Trainer profiles

- **Each trainer has its own profile**, remembered by its name and used as soon as it connects. Your old trainer mass setting goes to the first trainer you connect.
- **Trainer test:** **☰ → Settings → Trainer test** offers two tests, each on its own: one measures, in about four minutes, the rider mass your trainer assumes, so that the resistance fits, and one finds the steepest gradient the trainer really gives. Neither is saved as a ride.
- The trainer mass moved from **Advanced** to the new **Trainer** section of the settings, where you can also delete a profile.
- **Full screen:** starting a ride switches to full screen by itself, and **F** turns it on or off.
- **Skip from the keyboard** is now **Enter** pressed twice (it was **N**): the first press frames the Skip button, the second skips.

## 0.17: Route races

- **Race your own times.** Every route has a table of your 10 fastest times, before and after the ride. A ride counts when you ride it from start to end at 100 % difficulty without a skip. The clock starts when you press **Start**, and keeps running through pauses.
- **The ghost** of your fastest time rides with you on the profile and the map, and shows how many seconds you are ahead or behind. Switch it off with **Ghost** in **☰ → Settings**.
- Times are kept on this device only. Rides from before this version have none.
- **Choosing a ride no longer starts it.** The button now says **Load ride** (it was **Start ride**). The app then shows a big **Start ▶** button, and the ride begins when you press it, so you have time to switch on the fan first.

## 0.16: Wind and route speed

- **Your speed on a route now comes from your power.** The app works it out from your power, weight, drag, rolling resistance, the road, and the wind, as on a real road. The gear you are in, and a trainer that cannot give all the resistance asked for, no longer change your time. Speed builds up, and carries you over a crest.
- **Wind:** a route can have a wind, read from its GPX file. You feel the headwind or tailwind as the road turns, and see it on the map and beside the route figures.
- The built-in **Dutch Headwind Championships** (80 km/h from NNE) is new, and **Mt Ventoux** now has 20 km/h from the north-west.
- The app now changes only the trainer’s gradient, which every trainer applies. The **Gearing mode** setting is gone.
- The time estimate counts the wind, and allows up to 70 km/h downhill instead of 45.

## 0.15: Route overview map

- Choose a route by where it is: the **List / Map** switch in the route picker shows all your routes on a world map. Zoom from the whole world to a single valley, pick a marker to see its route up close, and start the ride from its card.
- The search and the filters work on the map too. Routes are added in the list.
- The map needs a window of at least 700 × 500 px and **Map background**. It loads map pictures from OpenTopoMap for the areas you look at.

## 0.14: Zones

- **Power zones** from your FTP and **heart rate zones** from your maximum heart rate, with Strava’s boundaries. Enter the maximum and change the boundaries in **☰ → Settings → Zones**.
- While riding, power and heart rate fields and the workout target show their zone.
- A route ridden below 100 % difficulty, or with a skip, is saved as indoor cycling, so that Strava matches no segments with it.
- After the ride, the ride dialog shows the time in each zone. The coach folder gets the zones and the times too.

## 0.13: Ride fields

- Choose what you see while riding: **☰ → Settings → Ride fields** switches fields on and off and puts them in your order.
- New fields: power, W/kg, cadence, and heart rate averaged over a few seconds or the ride, normalized power, % of FTP, the power of the current workout step, average speed, VAM and metres climbed on routes, work in kJ, energy in kcal, **W′ left**, and the work above critical power.
- The screen shows as many fields as fit, so a large screen shows more. **Field size** sets how big they are.
- **Hide fields without data** leaves out what there is nothing to show for.
- **W′ left** turns amber or red when it will not comfortably last to the end of your route or workout.
- On a route, the difficulty is outlined in red when it is not 100 %, as the gradient shown is then not the road’s.
- Average cadence now leaves out the time you are not pedaling, everywhere, including the `.fit` file and earlier rides.

## 0.12: Route map

- Fixed: climbs felt far too light and were ridden far too fast, because the app never sent more than about a tenth of the trainer’s highest gradient (2.7 % on a Decathlon RCR). Descents are now sent to the trainer too.
- On a climb, the app warns you if the resistance does not fit your weight, and the session log notes when the resistance is limited.
- The **☰** menu is grouped into **Training**, **App**, and **Help**. The calibration ride and the debug drawer moved to **☰ → Settings**, under **Troubleshooting**.
- Secondary buttons are lighter and have a clearer outline, so they are easier to see.
- The gradient and difficulty **−** and **+** buttons are slanted like the other ride controls.
- In ERG, the **−5 W** and **+5 W** buttons are narrower, next to the target.
- On a route, **Skip** now jumps to the next change of colour in the profile (before, only to the next climb, and not while on one). The skipped part turns grey, and its ascent does not count as climbed. The profile colours short stretches together with their neighbours.
- Routes are now drawn on a dark topographic map from OpenTopoMap, with relief, contours, roads, water, and place names: in the climb view, the ride view, and the route preview.
- In the climb view, the map follows you, about 5 km across. **Whole route** and **Follow** switch between the two.
- The map background is **on by default**. It loads map pictures from OpenTopoMap, whose server sees your IP address and which area you look at. Turn it off with **Map background** in **☰ → Settings**, and the app asks for nothing.
- Without a connection, the route is drawn as a line, as before.
- While the map follows you, your dot now sits back from the middle, so that about two thirds of the map show the road ahead. North is still up.
- The map that follows you now moves smoothly instead of in steps of one second.
- Trainer App is now free software under the GNU General Public License, version 3 or later. **About** links to the source code, the license, and the notices for third-party parts.

## 0.11: Strava hand-off

- The ride dialog has a **Strava** block. **Download .fit and open Strava** downloads the file and opens Strava's upload page in a new tab. **Copy description** copies the figures of the ride as a short text to paste into Strava.
- The app still sends nothing to Strava and needs no account link.
- On phones and other small screens, the ride view has a compact layout, and the shift buttons no longer cover the values.
- **Discard** on an interrupted ride asks before it deletes the ride.
- The button that starts a workout or route says **Start ride** (it was **Select** or **Use these values**).
- The target power is shown large beside your power, and averages and maximums are easier to read.
- The ride dialog names the ride, shows its figures (also for a free ride), and highlights one button: **Download .fit and open Strava**. The plain download is now **Download .fit only**.
- The history shows each ride's route or workout and average power.
- **Esc** closes dialogs, the start dialog and the ride view warn when no trainer is connected, and the first-run questions say what is still missing.
- A ride time past one hour fits its tile.
- In ERG, the buttons read **−5 W** and **+5 W**, with the target between them.
- A workout shows its planned ERG steps as ERG before the ride starts.
- The title bar is shorter once your devices are connected, and the route filters fit on a phone.
- **Stop ride** in **Workout complete** stops at once.
- The route **Camino de St Jacques** is spelled correctly, and the synthetic sample climb is no longer among the built-in routes.
- A new look: pine and chalk colors with green, a narrow typeface from road signs, contour lines that are drawn anew at every launch (closer together when the road is steeper), the gradient in its road color, slanted buttons, and a new logo and app icon.
- **Milestones** show how much is left: distance and climbing on a route, time and steps in a workout, and the next 5 km and 10 minutes in a free ride.
- ERG is now violet everywhere, so green means you.
- The **Start a ride** dialog shows three equal choices, each with its own picture and colour, and closes with **×**.
- In mock mode (`?mock`), **Skip** fills the skipped step or the way to the next climb with the data it would have recorded, to make test rides quickly.
- The frames of buttons, dialogs, and fields are brighter, so they stand out against the dark background.

## 0.10: Ride image

- After **Stop**, a dialog offers the ride instead of downloading the `.fit` by itself: **Download .fit**, and for a route or workout ride a 1080 × 1350 px picture with **Download PNG** and, where the browser can share files, **Share**.
- The route card shows the profile you rode, coloured by gradient, with distance, time, ascent, power, speed, and heart rate. The workout card shows the segments (steps not reached are dimmed) and the result of a test.
- **History** opens the same dialog for past rides.
- The `.fit` file is named like the picture: `2026-12-21-1000-col-de-la-madone.fit`.
- The app has a version number, shown in **☰ → Settings → About**, and a **User guide** as the first item of the **☰** menu. A snack bar announces a new version, and updates now install with one reload, also when the app was only resumed.

## 0.9: Physical gears

- Ride with the bike's own gears: the app only simulates the road. Chosen in the first-run questions or in the settings.

## 0.8: Coach links

- A coach in a chat window can give a link that opens the app with a workout or route selected (and parameters set). A link never starts a ride or changes your library.

## 0.7: Route library

- A route list with search, filters, sorting, favorites, recent routes, elevation thumbnails, and a time estimate from your FTP.
- More built-in routes: Albispass, Gotthard (Tremola), Nufenen Pass, Camino de St Jaques, Col de la Madone, and Wuling Pass.
- Dialogs close with a click on the background when nothing would be lost. ERG eases in from a standstill, and Harder and Easier adjust the target by 5 W.

## 0.6: Workout library

- A workout picker with search, type chips, duration chips, favorites, and recent workouts. Seventeen built-in workouts, and your own can be added and deleted.

## 0.5: Coach folder

- Share a folder with a coach or AI agent on the same computer: workouts and routes go in through `inbox/`, and rides, your power profile, and session logs come out.
- Better FTP test and three critical power tests. Plain-language connection errors that can be dismissed, and a session log.

## 0.4: Climbs

- Ride a real road from a GPX file: the app sets the gradient from the route's profile, scaled by the difficulty (10 to 100 %). Route card with profile and map, skip to the next climb, and built-in routes.
- Start dialog (free ride, workout, or route), first-run onboarding, burger menu, gear tables by chainring and cassette, and confirm dialogs.

## 0.3: Structured workouts

- Workouts of timed steps (steady, free, ramp, max, repeat) with ERG or simulation control, parameters, a target graph, countdowns, skip, FTP estimates, and one lap per step in the `.fit` file.
- Standalone documentation of the workout format.

## 0.2: Ride history graphs

- Rolling graphs of the last 1, 3, 5, or 10 minutes behind the live tiles.

## 0.1: First version

- Virtual gearing of a single-sprocket smart trainer over Bluetooth (FTMS), heart-rate strap, mock devices, recording once per second with pause and recovery, `.fit` export for Strava, ride history, and a calibration ride.
