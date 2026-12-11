// The embed loader script, served at /embed.js. Sites add
//   <openprojectplan-project project="maple-street-pocket-park"></openprojectplan-project>
//   <script src="https://<this site>/embed.js" async></script>
// and the element becomes an iframe of /embed/p/<slug> that grows to fit its card.
// Attributes: project (a slug or a project link), lang (en, es), layout (card, compact),
// hide (comma-separated: image, summary, stats, roadmap, actions).

/** The loader's source, for a site at `origin` (https://plans.example.org). */
export function embedLoaderScript(origin: string): string {
  return `/*! OpenProjectPlan embed loader */
(function () {
  "use strict";
  var NAME = "openprojectplan-project";
  var ORIGIN = ${JSON.stringify(origin)};
  if (!window.customElements || window.customElements.get(NAME)) return;
  var frames = {};
  var count = 0;

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (event.origin !== ORIGIN || !data || data.type !== "openprojectplan:resize") return;
    var frame = frames[data.id];
    if (!frame || event.source !== frame.contentWindow || typeof data.height !== "number") return;
    frame.style.height = Math.max(60, Math.min(Math.ceil(data.height), 4000)) + "px";
  });

  function slugOf(value) {
    var match = /\\/p\\/([^\\/?#]+)/.exec(value);
    return match ? decodeURIComponent(match[1]) : String(value).trim();
  }

  class ProjectEmbed extends HTMLElement {
    static get observedAttributes() {
      return ["project", "lang", "layout", "hide"];
    }
    connectedCallback() {
      this.render();
    }
    attributeChangedCallback() {
      if (this.frame) this.render();
    }
    render() {
      var project = this.getAttribute("project");
      if (!project) return;
      if (!this.embedId) this.embedId = "opp-embed-" + ++count;
      var layout = this.getAttribute("layout") === "compact" ? "compact" : "card";
      var params = new URLSearchParams();
      var lang = this.getAttribute("lang");
      var hide = this.getAttribute("hide");
      if (lang) params.set("lang", lang);
      if (layout !== "card") params.set("layout", layout);
      if (hide) params.set("hide", hide);
      params.set("id", this.embedId);
      var src = ORIGIN + "/embed/p/" + encodeURIComponent(slugOf(project)) + "?" + params.toString();
      var frame = this.frame;
      if (!frame) {
        frame = document.createElement("iframe");
        frame.setAttribute("loading", "lazy");
        frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
        frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox");
        frame.style.cssText = "display:block;width:100%;border:0;color-scheme:light;height:" + (layout === "compact" ? 170 : 600) + "px";
        // The fallback link (shown before this script runs) names the project for screen readers.
        var link = this.querySelector("a");
        frame.title = (link && link.textContent.trim()) || this.getAttribute("label") || "OpenProjectPlan";
        if (!this.style.display) this.style.display = "block";
        this.replaceChildren(frame);
        this.frame = frame;
      }
      frames[this.embedId] = frame;
      if (frame.getAttribute("src") !== src) frame.setAttribute("src", src);
    }
  }

  window.customElements.define(NAME, ProjectEmbed);
})();
`;
}
