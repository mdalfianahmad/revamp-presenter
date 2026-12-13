# Tablet displays: setting up the tablets

Read by: a volunteer at the venue. About 10 minutes for the first tablet, 2 minutes for each one after that.

The laptop shows the audience screen on tablets over the venue's Wi-Fi. Each tablet shows the same picture as the big screen. Nobody needs to touch a tablet during the session.

You need:

- The laptop with Revamp Presenter on it.
- Android tablets with Chrome.
- A charger for each tablet.
- One Wi-Fi network that the laptop and every tablet can join.

Do the steps in order. Each step is one thing to do, and says what you should see after it. If you see something else, go to "When something goes wrong" at the end.

The addresses below are examples. Your laptop shows its own.

Going to a venue with no internet? Before you leave, run "Prepare for offline" in Settings while the laptop is still online, so the laptop has every slide to show on the big screen and the tablets.

## Part 1. On the laptop: turn tablet displays on

1. Connect the laptop to the venue's Wi-Fi.
   You should see: the Wi-Fi symbol on the laptop shows it is connected.

2. Open Revamp Presenter.
   You should see: the Home screen with three logos.

3. Click "Settings" in the bar on the left.
   You should see: the Settings screen.

4. Scroll down to the card called "Tablet displays".
   You should see: a tick box "Show the audience screen on tablets", a Port box with 8317 in it, and a Name box with revamp in it.

5. Tick "Show the audience screen on tablets".
   You should see: a list of addresses, a square black-and-white code, and "0 tablets connected". The first address is `http://revamp.local:8317/`, with "Save this one on the tablets" beside it. Under it is a number address, for example `http://192.168.1.10:8317/`.

6. On a Windows laptop, the first time only: when Windows asks about the firewall for Revamp Presenter, click "Allow access".
   You should see: the question closes. If Windows does not ask, go on to the next step.

The laptop remembers this. Next time you open Revamp Presenter, tablet displays start by themselves.

## Part 2. On each tablet

### Open the page

1. Connect the tablet to the same Wi-Fi as the laptop.
   You should see: the same Wi-Fi name as on the laptop.

2. Open the Camera app on the tablet.
   You should see: the camera picture.

3. Point the camera at the code on the laptop screen.
   You should see: a link `http://revamp.local:8317/` appear on the camera picture.

4. Tap that link.
   You should see: Chrome opens with a black page, or with the same picture as the big screen. On the laptop the card now says "1 tablet connected".

If the camera does not find the code, type the address instead:

1. Open Chrome on the tablet.
   You should see: Chrome with an address bar at the top.

2. Type `http://revamp.local:8317/` in the address bar.
   You should see: the address in the bar, as typed.

3. Tap Go on the keyboard.
   You should see: a black page, or the same picture as the big screen.

### Save it to the home screen

1. In Chrome, tap the three dots at the top right.
   You should see: a menu.

2. Tap "Add to Home screen".
   You should see: a small box with a name for the page.

3. Tap "Add".
   You should see: a new icon on the tablet's home screen. From now on, open the page with this icon.

### Keep the screen on ("Stay awake")

"Stay awake" keeps the screen on while the tablet is charging. It is inside Android's "Developer options", which are hidden until you turn them on. You do this once per tablet.

1. Open the Settings app on the tablet.
   You should see: the list of settings.

2. Tap "About tablet" at the bottom of the list.
   You should see: details about the tablet.

3. Find "Build number" on this screen (on some tablets it is inside "Software information").
   You should see: the words "Build number" with a code under them.

4. Tap "Build number" seven times quickly.
   You should see: a message "You are now a developer!" (the tablet may first ask for its PIN).

5. Go back to the main list of Settings.
   You should see: a new entry "Developer options" (on some tablets it is inside "System").

6. Tap "Developer options".
   You should see: a long list of switches.

7. Turn on "Stay awake".
   You should see: the switch is on. Its text says the screen will never sleep while charging.

8. Plug the charger into the tablet.
   You should see: the charging symbol at the top of the screen.

### Full screen

1. Tap the icon you saved on the home screen.
   You should see: the black page or the picture, with Chrome's address bar at the top.

2. Tap the screen once.
   You should see: the address bar goes away and the picture fills the whole screen.

### Check it

1. On the laptop, open any slide page and click "Send to screen".
   You should see: the same picture on the big screen and on the tablet within a moment.

Do Part 2 for every tablet. On the laptop the card counts them, for example "2 tablets connected".

## No projector: tablets only

When no projector or TV is connected and "No second display: open big window instead" is off, the laptop can still send to the tablets.

1. Look at the status at the top of the laptop screen.
   You should see: "Tablets only". "Send to screen" works and the tablets show the picture.

## When something goes wrong

### The card says the laptop is not on a network

The card shows "This laptop is not on a network. Code REMOTE-NO-NETWORK."

1. Connect the laptop to the venue's Wi-Fi.
   You should see: within 5 seconds the message goes away and the addresses appear.

### The card says the port is used

The card shows "Tablet displays could not start: port 8317 is used by another program. Code REMOTE-PORT."

1. Close other programs on the laptop that share the screen or serve web pages.
   You should see: nothing changes yet.

2. Untick "Show the audience screen on tablets".
   You should see: the message goes away.

3. Tick "Show the audience screen on tablets" again.
   You should see: the addresses and the code. If the message comes back, ask the maintainer: the port can be changed in the Port box (a number from 1024 to 65535), but then every tablet needs the new address saved again.

### The name address does not work at this venue

The card shows "The name address is not available here. Use a number address. Code REMOTE-NAME." Only number addresses are listed.

1. On the tablet, scan the code on the laptop (it now shows the number address).
   You should see: the page opens. Use this address at this venue only. Do not replace the saved icon.

### A blocked network

Some Wi-Fi networks (often "guest" networks) do not let devices reach each other. The laptop lists its address, but the tablet shows "This site can't be reached".

1. Ask the venue for a Wi-Fi network where devices can see each other.
   You should see: after you join it on the laptop and the tablets, the page opens on the tablets.

2. If the venue has none, turn on a phone's hotspot (or your own small router).
   You should see: a new Wi-Fi network named after the phone (or the router).

3. Join that network on the laptop.
   You should see: within 5 seconds the card lists a new number address.

4. Join that network on every tablet.
   You should see: the page opens on the tablets.

### The firewall question (Windows)

The first time tablet displays start, Windows may ask whether Revamp Presenter may use the network.

1. Click "Allow access".
   You should see: the question closes and tablets can open the page.

If someone clicked "Cancel" by mistake, tablets cannot reach the laptop:

1. On the laptop, open Start and type "Allow an app through Windows Firewall".
   You should see: a list of apps with tick boxes.

2. Click "Change settings".
   You should see: the tick boxes can now be changed.

3. Find Revamp Presenter in the list.
   You should see: its name with two tick boxes, "Private" and "Public".

4. Tick "Private".
   You should see: the tick in the box.

5. Click "OK".
   You should see: the list closes. The tablets can now open the page.

### The address has changed

The saved icon uses the name address `http://revamp.local:8317/`, so it keeps working when the laptop gets a new number address at another venue or after the router restarts.

1. If the saved icon does not open the page, scan the code on the laptop again.
   You should see: the page opens. If the card shows a different number address than before, that is normal.

### A grey dot in the corner of a tablet

A small grey dot in the bottom-right corner means the tablet has lost the laptop. The tablet keeps the last picture and tries again by itself every 2 seconds.

1. Wake the laptop if it is asleep.
   You should see: the laptop screen is on and Revamp Presenter is open.

2. Check the laptop's Wi-Fi.
   You should see: the same Wi-Fi name as on the tablet.

3. In Settings, look at the "Tablet displays" card.
   You should see: "Show the audience screen on tablets" is ticked and the addresses are listed. If it is not ticked, tick it.

4. Look at the tablet.
   You should see: the grey dot goes away within a few seconds, without touching the tablet.
