# SafeRoad

## Firebase sign-in setup

SafeRoad uses Firebase Authentication for email/password and Google sign-in. The SafeRoad API still checks each person's school role, linked student, and approval status.

1. In Firebase Console, open **Authentication → Sign-in method** and turn on **Email/Password**. Add `localhost` and your live website domain to **Authentication → Settings → Authorized domains**.
2. In the same **Sign-in method** page, turn on **Google** to show the Google sign-in option.
3. Create a Firebase web app and copy its API key, Auth domain, Project ID, and App ID into `client/.env` using the names shown in `client/.env.example`.
4. Create a Firebase Admin service account for the same Firebase project. Put its Project ID, service account email, and private key in the server environment using the names in `server/.env.example`. Keep the private key in a secret environment setting; do not commit it.
5. Restart the client and server. Existing SafeRoad accounts are linked the first time the user signs in with their old SafeRoad email and password. Both sign-in buttons use the role saved by the school. New parents and drivers can sign up with Google or email and password. Under **Account requests**, school staff confirm the child and mobile number or check the driver's licence. Applicants must sign in again after approval. Set the contact email in **Settings** so applicants can email the school for another review.

Firebase reset links are sent by Firebase. Add your deployed website domain to Firebase's authorized domains so the links work after deployment.

## Move the application database to Firestore

SafeRoad can use Firebase's standard Cloud Firestore database for all application records. In Firebase Console, create **Firestore Database** in the same project and choose the database location carefully; Google does not let you change its location later. Keep `MONGO_URI` in `server/.env` for the one-time copy from the current MongoDB database.

After Firestore is created and the Admin service account can access it, run `cd server` then `npm run migrate:firestore`. This copies users, buses, routes, students, trips, incidents, notifications, refresh tokens, and settings. It stops if the target collections already contain records and does not delete MongoDB data. Back up MongoDB before copying. Review the copied record counts, then set `DATABASE_PROVIDER=firestore` in `server/.env` and restart the API. Set the same variable in the Vercel server service after the copy is complete. Deploy Firestore indexes with `firebase deploy --only firestore:indexes`, then run `npm run backfill:student-search` from `server` with the same database settings to prepare existing student records for fast search.

Google login uses Firebase Auth, while SafeRoad's API continues to check user roles and school approval before returning school data. Firestore access stays on the server; the browser does not get direct database access.

SafeRoad helps a school share school bus updates with families. Parents can see the bus, route, stop time, and pickup or drop-off messages. School staff manage buses, routes, students, and new account requests.

See [USER_GUIDE.md](./USER_GUIDE.md) for printable steps for drivers, school staff, and parents/guardians, including help for student enrollment errors.

## What you can do

- **Parents:** See bus location and route updates for students linked to your account.
- **Drivers:** See your route and student pickup points, check the assigned bus QR before starting, record check-in/boarding/drop-off, view live trip counts, and report a problem. Drivers set up their phone in Profile and confirm with a face check, fingerprint or PIN when starting and finishing trips. Before a scheduled trip starts, drivers may add or remove students from that trip list; school student records remain managed by the school.
- **School managers:** Manage buses, routes, students, trips, and account requests.
- **School admins:** Manage staff accounts and school settings.
- **New parent accounts** use the child's name, class and guardian mobile number. The school links the student during approval.

Your school's buses, routes, student records, and accounts are stored in its Firestore database. SafeRoad does not show demo accounts on the sign-in page.

## What you need

- Node.js 24.x (matches the server runtime)
- A Firebase project with Authentication and a Cloud Firestore database
- A Firebase Storage bucket if the school wants to save profile, bus, or incident pictures
- MongoDB only if you are copying the current MongoDB records into Firestore

## Start the project on Windows

Open **two PowerShell windows** in the SafeRoad project folder.

### 1. Set up the server

```powershell
cd server
Copy-Item .env.example .env
npm install
npm run dev
```

The server uses Firestore. Add the Firebase Admin project ID, client email, and private key from the same Firebase project to `server/.env`. Keep this file private. `MONGO_URI` is only needed when you run the one-time MongoDB copy script.

### 2. Set up the website

In the second PowerShell window:

```powershell
cd client
Copy-Item .env.example .env
npm install
npm run dev
```

Open `client/.env` and add the Firebase web app values from **Firebase Console → Project settings → General → Your apps**. Turn on Email/Password and Google in **Authentication → Sign-in method**. Add `localhost` and your deployed website domain to **Authorized domains**.

Open `http://localhost:5173` in your browser. The server runs at `http://localhost:5000`.

## Test data

Automated tests use made-up accounts and records in a separate test database. The sign-in page has no demo accounts, and the server has no command to seed fake records into Firestore.

## Share real bus location

1. A driver opens **Navigation** on a phone and starts the assigned route.
2. The driver allows location access in the browser. SafeRoad sends the phone's GPS reading while the route is active.
3. Family and school maps check for new locations about every 4 seconds. Student boarding status is refreshed on the same interval; the notification feed checks about every 5 seconds. If GPS or internet stops, the map shows the last signal time and marks the bus offline.

GPS needs a secure website (HTTPS) in production. The browser asks the driver for permission. SafeRoad does not make up a bus location when no GPS reading is available.

## Check the project

Run the server tests:

```powershell
cd server
npm test
```

Build the website:

```powershell
cd client
npm run build
```

## Deploy with Vercel

This repository uses two Vercel services: `client` for the website and `server` for the API. The website calls the API on the same domain at `/api/v1`, so the browser does not need a private service binding.

1. Import this repository in Vercel with the repository root as the project root.
2. Add these environment variables to the Vercel project:
   - For the **server** service: `DATABASE_PROVIDER=firestore`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`. Use different long random values for both JWT secrets. Copy the exact bucket name from Firebase Console → Storage; do not guess it.
   - For the **client** service: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` from the Firebase web app settings.
3. Add the deployed website domain to Firebase Authentication's authorized domains, then deploy. Vercel sends `/api/*` to the API, and all other paths to the website.

For local Vercel routing, use a Vercel CLI release that supports Services and run `vercel dev --local` from the repository root. The Services feature is currently in beta on Vercel. The CLI installed in this workspace (54.14.2) does not understand service-target rewrites, so local Vercel routing still needs verification with a newer compatible CLI.

Profile, bus, and incident images are uploaded to the configured Firebase Storage bucket. Set `FIREBASE_STORAGE_BUCKET` to the exact bucket name from Firebase Console → Storage. Uploads use a 2 MB per-image limit and JPEG, PNG, or WebP formats.
