"""Automated local UI regression with generated media and a disposable library."""

import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

from test_studio import fixture


def wait(page, expression):
    for _ in range(300):
        if page.evaluate(expression):
            return
        time.sleep(0.1)
    raise AssertionError((expression, page.locator("#error").inner_text()))


url = "http://127.0.0.1:4181"
with tempfile.TemporaryDirectory() as tmp:
    manifest = fixture(Path(tmp))
    with subprocess.Popen(
        [sys.executable, "-B", "server.py"],
        env=dict(os.environ, STUDIO_ROOT=str(Path(tmp) / "library")),
    ) as server:
        try:
            for i in range(100):
                if server.poll() is not None:
                    raise RuntimeError("Test server exited. Check port 4181.")
                try:
                    with urlopen(url, timeout=0.3):
                        break
                except OSError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("Startup timeout")
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel="chrome")
                page = browser.new_page()
                errors = []
                page.on("pageerror", lambda exc: errors.append(str(exc)))
                page.goto(url)
                page.fill("#path", str(manifest))
                page.click("#import")
                page.click("[data-op=preview]")
                wait(page, "document.querySelector('video').readyState >= 2")
                page.click("[data-tab=publish]")
                page.fill("#music", "Synthetic tones")
                page.check("#kids")
                page.check("#privacy")
                page.click("[data-op=package]")
                wait(page, "!busy && s.cut.kids")
                page.click("[data-op=render]")
                page.wait_for_selector('[data-file="final.mp4"]')
                review = browser.new_page()
                review.goto(url + "/?review")
                review.click('[data-role="Co-designer"]')
                wait(page, "s.reviews['Co-designer']")
                page.click("[data-tab=night]")
                page.click("[data-role=Jason]")
                wait(page, "s.reviews.Jason")
                page.once("dialog", lambda dialog: dialog.accept())
                page.click("[data-op=publish]")
                page.get_by_text("Episode 1 must be filmed", exact=False).wait_for()
                page.click("[data-tab=edit]")
                page.locator(".row input").first.fill("1")
                page.click("[data-op=timeline]")
                wait(review, "s.cut.ranges[0][0]===1 && !s.reviews.Jason")
                assert not errors, errors
                browser.close()
                print("Synthetic editor and review window passed")
        finally:
            server.terminate()
