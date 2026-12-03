# Code Reviewer

A standalone GitHub App backend that reviews pull request patches through OpenRouter and posts a GitHub **Comment** review. It runs on Node.js 24+ and uses Node's built-in HTTP, crypto, and fetch APIs.

## 1. Prepare the workspace

```sh
cp .env.example .env
openssl rand -hex 32
```

Paste the generated value into `GITHUB_WEBHOOK_SECRET` in `.env`. Save the same value for the GitHub App form.

Create an [OpenRouter API key](https://openrouter.ai/settings/keys) and set `OPENROUTER_API_KEY`. Pick a chat model from the [OpenRouter catalog](https://openrouter.ai/models) and copy its exact model ID to `OPENROUTER_MODEL`. Keep the key and `.env` private. Patches are sent to OpenRouter and its selected model provider, so use a test repository whose code you can share with that service.

## 2. Get a public HTTPS webhook URL

For local development, forward a public HTTPS endpoint to port 3000 using a tunnel or [GitHub's webhook proxy walkthrough](https://docs.github.com/en/webhooks/testing-and-troubleshooting-webhooks/testing-webhooks). For a hosted setup, deploy this project to an always-on Node.js service with `npm start` as its start command and HTTPS enabled. Use the host's environment settings for secrets.

The webhook path is `/webhooks/github`. With a tunnel, use the full HTTPS URL that forwards POST requests to that path.

## 3. Register the GitHub App

1. Open [GitHub App settings](https://github.com/settings/apps) and choose **New GitHub App**. For an organization-owned app, use that organization's **Settings → Developer settings → GitHub Apps**.
2. Enter an available app name. Set **Homepage URL** to your project page or public app URL.
3. Under **Webhook**, enable **Active**. Enter the HTTPS webhook URL from step 2 and the webhook secret from step 1.
4. Under **Repository permissions**, set **Pull requests** to **Read and write**. Under **Subscribe to events**, select **Pull request**.
5. Choose **Only on this account** for a private app, then click **Create GitHub App**.
6. Copy the numeric **App ID** from the app's settings into `GITHUB_APP_ID`.
7. Under **Private keys**, click **Generate a private key**. From a shell, encode the downloaded PEM into one line, replacing the example path.

   ```sh
   openssl base64 -A -in "/path/to/downloaded-private-key.pem"
   ```

   Paste the output into `GITHUB_PRIVATE_KEY_BASE64` in your local environment or host's secret settings. Base64 preserves the PEM formatting and must be handled as a private key. GitHub supplies the installation ID with each webhook, and the server obtains the short-lived installation token automatically.

[GitHub's App registration guide](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)

## 4. Allow a test repository and verify

Set `REVIEW_ALLOWED_REPOSITORY_IDS` to the comma-separated numeric IDs of repositories authorized to use your model credits. The public test repository `Akash-035/Akash-035` has ID `526665407`. Use a branch in an approved repository for the test PR. Fork PRs and repositories outside the list are ignored before any model request.

```sh
npm start
curl http://localhost:3000/health
```

Expect `"ready":true` after filling the environment. This endpoint checks local configuration. Open the app's **Install App** tab, choose the account, and select one test repository. Open a small, non-draft PR that changes a source file. GitHub should show a successful delivery under the App's **Advanced → Recent Deliveries**, and the bot should post an **AI code review** in the PR. If GitHub sent its initial ping before the server was ready, redeliver it after startup.

A valid PR webhook receives HTTP 202 when accepted. Check the server logs for the final outcome. If review generation fails, fix the logged problem and redeliver the event in GitHub. The starter processes reviews in memory, so a server restart can interrupt work. It targets a single running instance and uses a review marker to recognize previously reviewed commits. Draft, stale, and empty reviews are skipped. The reviewer examines available text patches up to a 40,000-character input budget and reports omitted files.

```sh
npm run check
```

## Deploy the reviewer

1. Push the source to a Git repository connected to an always-on hosting service. The included Dockerfile copies only the manifest and app source. Keep the local `.env` and private key out of Git.
2. Create a single-instance Docker web service with the health check path set to `/health`. In the host's secret settings, enter the required variables from your local `.env`. Let the host provide `PORT`. For Render, follow [Docker on Render](https://render.com/docs/docker).
3. Set `OPENROUTER_MODEL=openrouter/free` to use the model router that reviewed the public test PR, or keep Flint as the primary and set `OPENROUTER_FALLBACK_MODEL=openrouter/free`. The fallback receives the same diff if the primary returns no review text. Select models permitted to process the repository's code.
4. After `https://YOUR_HOST/health` returns HTTP 200 and `"ready":true`, update the GitHub App's webhook URL to `https://YOUR_HOST/webhooks/github`. Keep the webhook secret the same on GitHub and the host.
5. Push a new commit to a test PR. Verify HTTP 202 in the GitHub App's **Advanced → Recent Deliveries**, then confirm a bot review appears for the new commit.

## Product page and review usage dashboard

The product page is served at `/`. The dashboard at `/dashboard` uses a GitHub App user access token to read repositories the signed-in user and the app can both access. It counts posted bot reviews on the 12 most recently updated PRs per selected repository, including historical activity. Usage here means posted reviews and does not include OpenRouter tokens or cost.

To enable sign-in, add `https://YOUR_HOST/auth/github/callback` to **Callback URLs** in the GitHub App settings. In Render's environment settings, set `PUBLIC_BASE_URL` to `https://YOUR_HOST`, copy the GitHub App's **Client ID** into `GITHUB_CLIENT_ID`, and generate a **Client secret** for `GITHUB_CLIENT_SECRET`. A deployment without these settings still serves the product page and reviews webhooks. For local sign-in, use `http://localhost:PORT` as the origin and register its matching callback separately.

Sessions last up to one hour and stay in memory on the single Render instance. Restarting or spinning down the instance requires a fresh sign-in. GitHub serves as the source for review history.
