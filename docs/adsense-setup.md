# Google AdSense setup for TAMED

Current state: publisher ca-pub-6754075993706779 is configured for ownership verification through the meta tag and /ads.txt. Advertising remains disabled pending Google approval, ad-unit codes and consent setup. No ad script is loaded and empty placements do not occupy space.

## First: create the account

1. Open https://adsense.google.com/start/ and sign in with the Google account that should own the publisher account.
2. Enter tamed.online as the website. Complete Google's account setup with accurate country and payment information in Google, not in this chat.
3. Find the publisher ID in Account > Settings > Account information or in the site connection code. Share the public `pub-...` / `ca-pub-...` ID with the site maintainer. Passwords and payment details are not needed.

## Connect the site for review

Set only publisherId in src/config/adsense.json, leaving enabled, siteApproved and consentConfigured false. Rebuild/deploy. The site then includes the google-adsense-account ownership meta tag and publishes /ads.txt using the actual publisher ID. Use Meta tag or ads.txt verification in AdSense, then request the site review. There is no promise of approval or earnings.

## After Google approves the site

1. In Ads > By ad unit > Display ads create two Responsive units: TAMED Article End and TAMED Home Feed.
2. Put their numeric ad-slot IDs into articleEnd and homeFeed in the same settings file.
3. In Privacy & messaging configure Google's certified consent messages and the applicable privacy choices. A homemade notice does not replace the required certified CMP for EEA/UK/Switzerland traffic.
4. Keep Auto ads, anchor ads and vignette ads off for this integration. This site uses the manually selected units; do not inject additional ad code globally or into private writing/review pages.
5. Only after approval and consent setup, set siteApproved, consentConfigured and enabled true, rebuild and deploy.

## Placement and behaviour

- Public articles: after the reader, outside the paginated manuscript and fullscreen reader element, before the conversation/rating area.
- Homepage: between journal sections.
- Drafts, account desks, login, certificates and anonymous review pages: no ad units.
- Ad units are labelled Advertisements and initialise near the viewport. Each unit is requested once; there is no timed refresh and no forced clicking.
- Entering or leaving an ad-eligible page uses document navigation when ads are active, preventing public-page ad scripts from persisting into private account pages.
- A blocked script or unfilled unit is omitted. No placeholder publisher ID, fabricated ad or fake revenue is displayed.

Google references:
- https://support.google.com/adsense/answer/7584263
- https://support.google.com/adsense/answer/9274025
- https://support.google.com/adsense/answer/13554116
- https://support.google.com/adsense/answer/1348695
