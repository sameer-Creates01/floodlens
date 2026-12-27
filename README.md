# FloodLens

**Snap a flooded street, see how risky it looks, and warn others on a map.**

**Try it:** https://floodlens-x3iq.vercel.app
I built this for ForgeHacks December 2026, in the AI for Social Good track.

<p>
  <img src="flood-result.png" width="330" alt="A waterlogged field rated ankle-deep, with the score breakdown">
  <img src="no-flood.png" width="330" alt="A dry drain correctly reported as no flooding">
</p>

*Both are from my own testing on a phone. The waterlogged field got a rating, and the dry drain didn't.*

## Why I made this

When it rains hard, you often don't know a street is flooded until you're standing in front of it. By then you have to turn back, or worse, try to cross it.

Someone nearby has usually already seen that water. I wanted them to be able to share it in a few seconds, with just a photo.

## What you can do with it

- Take a photo, or pick one from your gallery
- Mark the spot using GPS or by tapping the map
- Get an estimate of the water depth and see what hazards are visible
- See exactly how the risk score was calculated
- Look at recent reports as coloured pins on the map

Reports disappear after 6 hours, because flood water changes quickly. If there's no flooding in the photo, I don't create a pin or keep the picture.

One rule I stuck to: **FloodLens never tells you a place is safe.** Avoid entering floodwater. In an emergency in India, call **112**.

## How it works

I use Google Gemini to look at the photo. It answers a few specific questions: is this a flood, how deep is the water (ankle, knee or waist), is it moving, what hazards can you see, and how sure are you?

I didn't want the AI to invent a risk number, so **the score is calculated by my code**:

| What counts | Points |
|---|---|
| Ankle / knee / waist deep water | 25 / 55 / 85 |
| More than 10 mm of rain expected in the next 3 hours | +10 |
| 2 or more other devices reported flooding within 300 m in the last 3 hours | +10 |

The maximum is 100. Then the rating is decided like this:

1. If the water is moving, it's always **High**
2. If not, and the AI is less than 60% confident, it says **Uncertain**
3. Otherwise 70+ is **High**, 40–69 is **Medium**, and below 40 is **Lower risk, still avoid**

```mermaid
flowchart LR
    A["Phone<br/>compress photo, remove EXIF"] --> B["Next.js server<br/>limits and file checks"]
    B --> C["Gemini<br/>reads the photo"]
    C --> D{"Flood?"}
    D -- No --> E["Tell the user<br/>keep nothing from the photo"]
    D -- Yes --> F["Score it in code"]
    G["Open-Meteo<br/>rain forecast"] --> F
    H[("Supabase<br/>database and photos")] -- nearby reports --> F
    F --> H
    H --> I["Map<br/>Leaflet and OpenStreetMap"]
```

**Tools:** Next.js, TypeScript, Tailwind CSS, Leaflet, Supabase, Gemini (`gemini-3.8-flash`, with `gemini-3.5-flash-lite` as a backup), Open-Meteo, Zod, Vitest and Vercel.

## Things that broke along the way

- **The map couldn't read my own database.** I kept getting `permission denied for table reports` until I gave the server role the right permissions.
- **My phone only opened the camera.** I couldn't upload a saved photo, so I added a separate Gallery button.
- **Uploads kept timing out.** The AI call had no time limit. I added one, plus a backup model, and uploads started working.

## What it can't do yet

- Depth is a guess from a single photo, so it can be wrong
- I haven't measured its accuracy on a labelled set of photos
- Nobody checks the reports, so someone could upload an old or unrelated picture
- An empty area on the map doesn't mean it's dry
- It isn't connected to any official warning system
- It's only in English for now

## Privacy

Photos are shrunk on your phone before upload, which also removes hidden data such as camera location. Device IDs and IP addresses are stored only as scrambled hashes, and each device can upload 6 reports in 10 minutes.

**Keep in mind:** your photo is sent to Google's Gemini API, and saved flood photos and pin locations are **public**. Faces and number plates aren't blurred, so please don't upload photos where someone can be recognised.

## About the Demo pins

The five pins marked **Demo** are sample data with placeholder graphics, not real floods. I added them so you can explore the map even on a dry day.

## Run it yourself

You need Node.js 22.12 or newer.

```bash
git clone https://github.com/sameer-Creates01/floodlens.git
cd floodlens
npm install
npm run dev
```

Then open http://localhost:3000. Without API keys it runs with a clearly labelled **Mock AI**, which is switched off on the live site. To connect the real services, follow [SETUP.md](./SETUP.md). Run the tests with `npm test`.

## What I want to add next

- "Still flooded" and "Water cleared" buttons, so people can confirm reports
- A list of the worst areas for volunteers
- Hindi
- Sharing a report on WhatsApp

## The help I had

I built FloodLens with help from AI coding tools, Google Antigravity and Claude.

Made by [Sameer](https://github.com/sameer-Creates01).
