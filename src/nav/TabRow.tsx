/** A row of tabs, one look for every view that has them (US-063-AC1, US-064). The view shows the open tab's content. */
import "./tab-row.css";

export interface TabItem {
  id: string;
  label: string;
}

export function TabRow({ label, tabs, selected, onSelect }: { label: string; tabs: readonly TabItem[]; selected: string; onSelect(id: string): void }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" role="tab" className="tabs__tab" aria-selected={tab.id === selected} data-tab={tab.id} onClick={() => onSelect(tab.id)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}
