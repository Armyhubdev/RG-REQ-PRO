# RG REQUEST PRO

A mobile-friendly Fetch + XMLHttpRequest bookmarklet inspector.

## Files
- `index.html` — setup page that generates a short bookmarklet for your GitHub Pages URL.
- `rg-request-pro.js` — actual request monitor.
- `README.md` — setup notes.

## Deploy with GitHub Pages
1. Create a public repository named `rg-request-pro`.
2. Upload these files to the repository root on the `main` branch.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select branch `main`, folder `/(root)`, then Save.
6. Wait for the Pages deployment to complete. Your site will be:
   `https://YOUR-USERNAME.github.io/rg-request-pro/`
7. Open that page and enter your GitHub username to generate the bookmarklet.

## Android
Create any bookmark, edit its URL to the generated `javascript:` code, save, then tap it on a page you are authorized to inspect.

## Scope and privacy
This tool patches page-context `window.fetch` and `XMLHttpRequest` after activation. It does not capture browser-wide traffic, other tabs, service-worker internal requests, or calls made before activation. CSP may block loading the external script. CORS rules still apply. Sensitive-looking header names and common secret keys in JSON/form data and URL parameters are masked, but redaction cannot guarantee that every secret is removed. Review logs before exporting or sharing. Logs stay in the current page memory and are not uploaded by this project.

Use only on websites you own or are authorized to test.
