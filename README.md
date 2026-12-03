# Reviewer

A PR-style review page for local git changes, without a PR. Comment on lines, then copy the comments as a prompt for your AI tool. It never changes the repo you review.

## Install

```sh
cd ~/Developer/reviewer
npm install
npm run build
ln -s ~/Developer/reviewer/bin/review /usr/local/bin/review   # or any folder on your PATH
```

## Use

```sh
review ~/migrosonline/migrosapp        # or run `review` inside a repo
review . --no-open                      # print the URL, do not open the browser
```

The first run starts the server and keeps the terminal busy (Ctrl-C stops it). Running `review` for another repo while it runs adds that repo to the same page.

Comments and "viewed" ticks are stored in `~/Library/Application Support/reviewer`, never inside the reviewed repo.

## Develop

```sh
npm test          # unit and API tests
npm run build     # builds the web page into dist/web
```

There is no separate dev server for the page: after changing `src/web`, run `npm run build` and reload. The local API only accepts requests from its own address (`127.0.0.1` or `localhost` on its port), which keeps other web pages from reading your code through the browser.

Drafts are kept in the current browser tab while it remains open. Switching repositories or comparisons preserves each review's drafts for the rest of that session; reloading or closing the tab discards unsaved drafts. Saved comments remain on the server.
