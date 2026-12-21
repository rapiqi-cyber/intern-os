# Intern OS Clipper (Chrome Extension — Manifest V3)

One-click Chrome extension to extract job postings from **JobStreet**, **LinkedIn**, **Workday**, or any career portal and save them directly to your local **Intern OS** tracker (`http://localhost:3001/api/jobs/clip`).

## Load in Chrome (3 Steps)

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** using the toggle in the top-right corner.
3. Click **Load unpacked** and select this `extension/` folder (`D:\Resume\intern-os\extension`).

## Usage

1. Make sure your local Intern OS backend is running (`npm --prefix server run dev` on `http://localhost:3001`).
2. Open any internship posting on JobStreet, LinkedIn, Workday, or a company career page and click the **Intern OS Clipper** toolbar icon.
3. Review or tweak the auto-detected **Company**, **Role**, **Location**, and **JD Text**, then click **Save to Intern OS**.
