import { ArrowRight, BadgeCheck, ClipboardList, Radio } from "lucide-react";

export default function PreparednessCard() {
  return (
    <section
      className="preparedness-card"
      id="preparedness"
      aria-labelledby="preparedness-heading"
    >
      <div className="preparedness-heading">
        <div className="section-icon section-icon-amber">
          <ClipboardList size={17} aria-hidden="true" />
        </div>
        <div>
          <p className="eyebrow">COMMUNITY READINESS</p>
          <h2 id="preparedness-heading">Stay a step ahead</h2>
        </div>
      </div>
      <p className="preparedness-intro">
        Use local observations and official guidance together when making
        decisions.
      </p>
      <ul className="preparedness-list">
        <li>
          <span className="readiness-icon">
            <Radio size={15} aria-hidden="true" />
          </span>
          <span>
            <strong>Follow trusted local alerts</strong>
            <small>Check updates from local authorities and emergency services.</small>
          </span>
          <ArrowRight size={15} aria-hidden="true" />
        </li>
        <li>
          <span className="readiness-icon">
            <BadgeCheck size={15} aria-hidden="true" />
          </span>
          <span>
            <strong>Keep essentials accessible</strong>
            <small>Know where important documents, medication, and contacts are.</small>
          </span>
          <ArrowRight size={15} aria-hidden="true" />
        </li>
      </ul>
      <p className="preparedness-footnote">
        Rainwise estimates do not replace official warnings or emergency advice.
      </p>
    </section>
  );
}
