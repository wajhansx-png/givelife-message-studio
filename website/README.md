# GiveLife Foundation site

A one-page static site. No build step: open `index.html` through any web server.

## Change the words and numbers
Edit `content.json`: the example amount in the calculator (`exampleNeed`, PKR), the gift sizes, and the Easypaisa number and account name.

## Add reels (proof)
1. Put each video in `media/reels/` (MP4, H.264, vertical 9:16, 720x1280 is plenty, keep it under 2 MB) and a still picture with the same name (`.jpg`).
2. List it in `reels.json`. Newest first:

```json
{
  "reels": [
    {
      "title": "Payment sent",
      "kind": "Payment proof",
      "caption": "One line about what the reel shows.",
      "src": "media/reels/payment-1.mp4",
      "poster": "media/reels/payment-1.jpg",
      "audio": false,
      "verified": true
    }
  ]
}
```

`audio: true` shows a sound button (reels start muted). `verified: true` adds the Verified badge.
While the list is empty, the page shows three quiet empty frames.
