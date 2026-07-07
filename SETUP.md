# Google Calendar OAuth Setup Guide

This guide walks you through setting up Google Calendar API access for the Academic Reading Block Chrome Extension.

## Prerequisites

- A Google account
- The extension loaded in Chrome (you'll need the Extension ID)
- Access to [Google Cloud Console](https://console.cloud.google.com/)

## Step 1: Create a Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click the project dropdown at the top → **New Project**
3. Name: `Academic Reading Block` (or any name you prefer)
4. Click **Create**
5. Make sure the new project is selected in the dropdown

## Step 2: Enable the Google Calendar API

1. In the left sidebar, go to **APIs & Services → Library**
2. Search for **Google Calendar API**
3. Click on it → click **Enable**

## Step 3: Configure the OAuth Consent Screen

1. Go to **APIs & Services → OAuth consent screen**
2. Select **External** user type → click **Create**
3. Fill in:
   - **App name**: `Academic Reading Block`
   - **User support email**: your email
   - **Developer contact email**: your email
4. Click **Save and Continue**
5. On the **Scopes** step:
   - Click **Add or Remove Scopes**
   - Search for and add:
     - `https://www.googleapis.com/auth/calendar.events`
     - `https://www.googleapis.com/auth/userinfo.email`
   - Click **Update** → **Save and Continue**
6. On the **Test users** step:
   - Click **Add Users**
   - Add your Google email address
   - Click **Save and Continue**
7. Review and click **Back to Dashboard**

> **Note**: While the app is in "Testing" status, only test users you've added can use the OAuth flow. This is fine for personal use.

## Step 4: Create OAuth 2.0 Credentials

1. Go to **APIs & Services → Credentials**
2. Click **Create Credentials → OAuth client ID**
3. Application type: **Chrome extension**
4. Name: `Academic Reading Block Extension`
5. **Item ID**: Enter your extension's ID
   - Find it at `chrome://extensions/` with Developer mode enabled
   - It looks like: `abcdefghijklmnopqrstuvwxyzabcdef`
6. Click **Create**
7. Copy the **Client ID** (looks like `123456789-xxxx.apps.googleusercontent.com`)

## Step 5: Configure the Extension

1. Open the extension's `manifest.json` file
2. Find the `oauth2` section:
   ```json
   "oauth2": {
     "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
     "scopes": [
       "https://www.googleapis.com/auth/calendar.events",
       "https://www.googleapis.com/auth/userinfo.email"
     ]
   }
   ```
3. Replace `YOUR_CLIENT_ID.apps.googleusercontent.com` with your actual Client ID
4. Save the file

## Step 6: Reload the Extension

1. Go to `chrome://extensions/`
2. Find **Academic Reading Block**
3. Click the **reload** button (circular arrow icon)
4. Open the extension → Dashboard → Connections tab
5. Click **Connect Google Calendar**
6. Complete the Google OAuth flow in the popup window
7. You should see a green status dot and your email

## Troubleshooting

### "This app isn't verified"

This is normal for development. Click:
1. **Advanced** → **Go to Academic Reading Block (unsafe)**
2. Then **Continue**

This warning only appears because the app isn't published in the Google marketplace.

### "Error: Invalid client_id"

- Make sure you copied the full Client ID including `.apps.googleusercontent.com`
- Make sure the extension ID in Google Cloud matches your actual extension ID
- Reload the extension after changing `manifest.json`

### "Error: Access denied"

- Make sure your Google account is added as a test user in the OAuth consent screen
- Make sure the Google Calendar API is enabled

### "chrome.identity.getAuthToken error"

- Check that the `oauth2` section in `manifest.json` is valid JSON
- Verify the `permissions` array includes `"identity"`
- Try removing and re-loading the extension

### Extension ID Changed

If you re-load the extension and the ID changes:
1. Go back to Google Cloud Console → Credentials
2. Edit your OAuth client
3. Update the Item ID
4. Reload the extension

> **Tip**: Pin the extension to your toolbar for quick access. Right-click the extension icon in the toolbar → "Pin".

## Security Notes

- The OAuth token is managed by Chrome's identity API — it's never exposed to web pages
- The extension only requests `calendar.events` scope — it cannot read your full calendar
- You can revoke access at any time from:
  - The extension's Dashboard → Connections → Disconnect
  - [Google Account → Security → Third-party apps](https://myaccount.google.com/permissions)
