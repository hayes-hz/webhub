"""Webhub 界面核验截图：登录 → 三个模块 → 新建弹窗"""
import pathlib
from playwright.sync_api import sync_playwright

BASE = "http://localhost:9210/"
OUT = pathlib.Path(__file__).parent / "shots"
OUT.mkdir(exist_ok=True)

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"]


def shot(page, name, full=False):
    path = OUT / f"{name}.png"
    page.screenshot(path=str(path), full_page=full)
    print(f"saved {path.name}  ({path.stat().st_size // 1024} KB)")


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=ARGS)
    page = browser.new_page(viewport={"width": 1500, "height": 940}, device_scale_factor=1, locale="zh-CN")

    errors = []
    page.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(600)
    shot(page, "01-login")

    page.locator(".login-card button[type=submit]").click()
    page.wait_for_selector(".sidebar", timeout=15000)
    page.wait_for_timeout(1500)
    shot(page, "02-projects")

    page.locator(".nav-item", has_text="部署记录").click()
    page.wait_for_timeout(1200)
    shot(page, "03-deployments")

    page.locator(".nav-item", has_text="用户管理").click()
    page.wait_for_timeout(1000)
    shot(page, "04-users")

    page.locator(".nav-item", has_text="项目").click()
    page.wait_for_timeout(800)
    page.locator('button:has-text("新建项目")').click()
    page.wait_for_timeout(700)
    shot(page, "05-create-modal")

    # ---- AI 助手 ----
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    page.locator(".nav-item", has_text="AI 助手").click()
    page.wait_for_timeout(1000)
    shot(page, "06-assistant-empty")

    page.locator(".sample", has_text="大小和数量限制").click()
    page.wait_for_selector(".msg.ai .msg-text, .msg.ai .msg-notice", timeout=25000)
    page.wait_for_timeout(900)
    toggle = page.locator(".src-toggle").first
    if toggle.count():
        toggle.click()
        page.wait_for_timeout(500)
    shot(page, "07-assistant-answer")

    page.locator('button:has-text("模型设置")').click()
    page.wait_for_timeout(800)
    shot(page, "08-assistant-settings")

    # ---- 操作结果提示位置（顶部居中）----
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    page.locator(".nav-item", has_text="项目").click()
    page.wait_for_timeout(700)
    page.locator('button:has-text("全部巡检")').click()
    page.wait_for_selector(".toast", timeout=20000)
    page.wait_for_timeout(500)
    shot(page, "09-toast-top-center")

    print("\n控制台错误：", errors if errors else "无")
    browser.close()
