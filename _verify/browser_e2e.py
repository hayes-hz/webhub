"""浏览器级集成验收：真实点选文件上传 → 自动发布 → 打开生成网址验证渲染"""
import pathlib
from playwright.sync_api import sync_playwright

BASE = "http://localhost:9210"
HERE = pathlib.Path(__file__).parent
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"]

SLUG = "browser-e2e"
results = []


def check(name, ok, detail=""):
    results.append(("PASS" if ok else "FAIL", name, detail))


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=ARGS)
    page = browser.new_page(viewport={"width": 1500, "height": 940}, locale="zh-CN")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    page.goto(BASE + "/", wait_until="networkidle")
    page.locator(".login-card button[type=submit]").click()
    page.wait_for_selector(".sidebar", timeout=15000)
    check("登录后进入控制台", page.locator(".sidebar").is_visible())

    # ---- 新建项目：真实选择文件 ----
    page.locator('button:has-text("新建项目")').click()
    page.wait_for_selector(".modal")
    page.locator(".modal input").nth(0).fill("浏览器验收站点")
    page.locator(".modal input").nth(1).fill(SLUG)
    page.locator(".modal input").nth(2).fill("v1.0.0")
    page.locator(".modal textarea").fill("由浏览器自动化验收脚本上传")

    # 走「选择文件夹」路径：浏览器只有这条路能携带子目录结构
    page.locator('.modal input[type="file"]').nth(1).set_input_files(str(HERE / "browser"))
    page.wait_for_timeout(400)
    check("文件夹选择后显示待上传清单", page.locator(".filelist").is_visible(),
          page.locator(".filelist-head").inner_text().replace("\n", " "))
    rels = page.locator(".filelist li .rel").all_inner_texts()
    check("目录结构被保留且站点根目录已归位", sorted(rels) == ["assets/hello.js", "index.html"], str(rels))

    page.locator('.modal button:has-text("发布项目")').click()
    page.wait_for_selector(".toast", timeout=20000)
    toast = page.locator(".toast").first.inner_text()
    check("发布成功提示含生成网址", "/sites/browser-e2e/" in toast, toast)
    page.wait_for_timeout(2200)

    row = page.locator("tbody tr", has_text="浏览器验收站点")
    check("项目列表出现新项目", row.count() == 1)
    if row.count():
        check("列表显示为在线", "在线" in row.first.inner_text())
        check("列表显示健康检查耗时", "HTTP 200" in row.first.inner_text(),
              row.first.inner_text().replace("\n", " | ")[:150])

    # ---- 打开生成的网址 ----
    site = browser.new_page()
    site.goto(f"{BASE}/sites/{SLUG}/", wait_until="networkidle")
    body = site.locator("body").inner_text()
    check("生成网址可访问且渲染正常", "浏览器验收站点已发布" in body, body.replace("\n", " "))
    check("站点子目录资源可用", "子资源加载成功" in body)
    site.close()

    # ---- 重新部署（行内按钮）----
    row.first.locator('button:has-text("重新部署")').click()
    page.wait_for_timeout(2000)
    check("重新部署成功", "重新部署完成" in page.locator(".toast").first.inner_text(),
          page.locator(".toast").first.inner_text())

    # ---- 删除项目 ----
    row.first.locator('button:has-text("删除")').click()
    page.wait_for_selector(".modal")
    page.locator('.modal button:has-text("确认删除")').click()
    page.wait_for_timeout(1800)
    check("删除后列表不再显示该项目",
          page.locator("tbody tr", has_text="浏览器验收站点").count() == 0)
    gone = browser.new_page()
    resp = gone.goto(f"{BASE}/sites/{SLUG}/")
    check("删除后发布地址失效", resp.status == 404, f"HTTP {resp.status}")
    gone.close()

    check("页面无 JS 报错", not errors, "; ".join(errors[:3]))
    browser.close()

print()
for state, name, detail in results:
    print(f"  [{state}] {name}" + (f" —— {detail}" if detail else ""))
failed = [r for r in results if r[0] == "FAIL"]
print(f"\n总计 {len(results)} 项：通过 {len(results) - len(failed)}，失败 {len(failed)}")
raise SystemExit(1 if failed else 0)
