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

## The words
`COPY.md` says why every line is written the way it is, with the research. Read it before you change a line. The hero line, the two page descriptions and the 20-dot heart assume 20 people x PKR 2,000 (the example in `content.json`).

## Where it lives
The main app serves this folder read-only at `/site/` (`site_files.py`; only listed file types, README and COPY are not served). The address in `index.html` (`canonical`, `og:url`, `og:image`, and the JSON-LD `url`) is the Oracle host: change those four places if the site moves to its own domain.

## Fonts
Both fonts are free (OFL) and served from `fonts/`, so no outside request is made. The Urdu font holds only the letters the hadith needs. If you change the Urdu text, make it again from the full Noto Nastaliq Urdu font (`pip install fonttools brotli`; `urdu.txt` holds the new Urdu text):

```
pyftsubset NotoNastaliqUrdu-full.woff2 --text-file=urdu.txt --layout-features='*' --flavor=woff2 --output-file=fonts/noto-nastaliq-urdu-hadith.woff2
```
