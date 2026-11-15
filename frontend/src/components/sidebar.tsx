import {
  CloudRain,
  Compass,
  LayoutDashboard,
  MapPinned,
  Bell,
  ShieldCheck,
} from "lucide-react";

export default function Sidebar() {
  return (
    <aside className="sidebar">
      <a className="brand" href="#overview" aria-label="Rainwise home">
        <span className="brand-mark">
          <CloudRain size={21} strokeWidth={2.2} aria-hidden="true" />
        </span>
        <span>
          <strong>rainwise</strong>
          <small>COMMUNITY CLIMATE</small>
        </span>
      </a>

      <div className="sidebar-section-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        <a className="side-nav-link active" href="#overview" aria-current="page">
          <LayoutDashboard size={18} aria-hidden="true" />
          <span>Overview</span>
        </a>
        <a className="side-nav-link" href="#local-weather">
          <Compass size={18} aria-hidden="true" />
          <span>Local conditions</span>
        </a>
        <a className="side-nav-link" href="#preparedness">
          <ShieldCheck size={18} aria-hidden="true" />
          <span>Preparedness</span>
        </a>
        <a className="side-nav-link" href="#notifications">
          <Bell size={18} aria-hidden="true" />
          <span>Notifications</span>
        </a>
      </nav>

      <div className="sidebar-spacer" />

      <div className="sidebar-location">
        <div className="sidebar-location-icon">
          <MapPinned size={17} aria-hidden="true" />
        </div>
        <div>
          <span>INITIAL COVERAGE</span>
          <strong>Benin City, Edo</strong>
          <small>Nigeria</small>
        </div>
      </div>

      <div className="sidebar-footer">
        <span className="footer-dot" />
        Built for community readiness
      </div>
    </aside>
  );
}
