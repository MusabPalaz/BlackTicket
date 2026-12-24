// swift docs/runbook/build-pdf.swift
// Prints runbook.html to docs/L1-Analyst-Runbook.pdf with the WebKit that is part of macOS.
// Text stays text, links work, and every section gets a bookmark.
import AppKit
import WebKit

struct Box: Decodable { let page: Int; let x, y, w, h: Double; let target: Int }
struct Mark: Decodable { let title: String; let page: Int }
struct Layout: Decodable { let links: [Box]; let sections: [Mark] }

let layoutScript = """
const pages = [...document.querySelectorAll('.page')];
const at = (e) => pages.indexOf(e.closest('.page'));
return JSON.stringify({
  links: [...document.querySelectorAll('a[href^="#"]')].flatMap((a) => {
    const p = a.closest('.page').getBoundingClientRect(), target = at(document.querySelector(a.hash));
    return [...a.getClientRects()].map((r) => ({ page: at(a), x: r.x - p.x, y: r.y - p.y, w: r.width, h: r.height, target }));
  }),
  sections: [...document.querySelectorAll('h2')].map((h) => ({
    title: h.dataset.number + '  ' + h.lastChild.textContent.trim(), page: at(h),
  })),
});
"""

@MainActor func build() async throws {
    let here = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
    let root = here.deletingLastPathComponent().deletingLastPathComponent()
    let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 794, height: 1123))
    view.loadFileURL(here.appendingPathComponent("runbook.html"), allowingReadAccessTo: root)

    var count = 0
    for _ in 0..<200 where count == 0 {
        try await Task.sleep(nanoseconds: 100_000_000)
        let state = try? await view.evaluateJavaScript("[document.documentElement.dataset.ready || '', document.documentElement.dataset.error || '']") as? [String]
        if let error = state?[1], !error.isEmpty { fatalError(error) }
        count = Int(state?[0] ?? "") ?? 0
    }
    guard count > 0 else { fatalError("runbook.html did not finish its layout") }
    let json = try await view.callAsyncJavaScript(layoutScript, contentWorld: .page) as! String
    let layout = try JSONDecoder().decode(Layout.self, from: Data(json.utf8))

    // A4 in points; one CSS pixel is three quarters of a point.
    var paper = CGRect(x: 0, y: 0, width: 595.28, height: 841.89)
    let scale = paper.width / 794
    let output = root.appendingPathComponent("docs/L1-Analyst-Runbook.pdf")
    let info = [kCGPDFContextTitle: "Black Ticket L1 Analyst Runbook"] as CFDictionary
    guard let context = CGContext(output as CFURL, mediaBox: &paper, info) else { fatalError("could not write \(output.path)") }
    for index in 0..<count {
        let top = try await view.evaluateJavaScript("document.querySelectorAll('.page')[\(index)].getBoundingClientRect().y + scrollY") as! Double
        let left = try await view.evaluateJavaScript("document.querySelectorAll('.page')[\(index)].getBoundingClientRect().x") as! Double
        let options = WKPDFConfiguration()
        options.rect = CGRect(x: left, y: top, width: 794, height: 1123)
        let single = try await view.pdf(configuration: options)
        let page = CGPDFDocument(CGDataProvider(data: single as CFData)!)!.page(at: 1)!
        context.beginPDFPage(nil)
        context.addDestination("page\(index)" as CFString, at: CGPoint(x: 0, y: paper.height))
        for link in layout.links where link.page == index {
            let y = paper.height - (link.y + link.h) * scale
            let area = CGRect(x: link.x * scale, y: y, width: link.w * scale, height: link.h * scale)
            context.setDestination("page\(link.target)" as CFString, for: area)
        }
        context.scaleBy(x: scale, y: scale)
        context.drawPDFPage(page)
        context.endPDFPage()
    }
    let bookmarks = layout.sections.map { [kCGPDFOutlineTitle: $0.title, kCGPDFOutlineDestination: $0.page + 1] as [CFString: Any] }
    CGPDFContextSetOutline(context, [kCGPDFOutlineChildren: bookmarks] as CFDictionary)
    context.closePDF()
    print("\(output.path): \(count) pages")
}

NSApplication.shared.setActivationPolicy(.prohibited)
Task { @MainActor in
    do { try await build(); exit(0) } catch { print(error); exit(1) }
}
NSApplication.shared.run()
