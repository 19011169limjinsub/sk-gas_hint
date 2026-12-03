import React, { useState } from 'react';
import { CloudSyncModal } from './components/layout/CloudSyncModal';
import { EventLogModal } from './components/layout/EventLogModal';
import { TopHeader } from './components/layout/TopHeader';
import { PlantProvider, usePlantStore } from './store/usePlantStore';
import { ExternalGHubView } from './views/ExternalGHubView';
import { Internal3DView } from './views/Internal3DView';
import { OperationsCenterView } from './views/OperationsCenterView';
import { ScadaHmiView } from './views/ScadaHmiView';

const PlantShell: React.FC = () => {
  const { state } = usePlantStore();
  const [eventLogOpen, setEventLogOpen] = useState(false);
  const [cloudSyncOpen, setCloudSyncOpen] = useState(false);
  const [cloudSyncSection, setCloudSyncSection] = useState<'sync' | 'settings'>('sync');

  const handleOpenCloudSync = (section: 'sync' | 'settings' = 'sync') => {
    setCloudSyncSection(section);
    setCloudSyncOpen(true);
  };

  const renderActiveView = () => {
    switch (state.activeTab) {
      case 'external':
        return <ExternalGHubView />;
      case 'internal3d':
        return <Internal3DView />;
      case 'scada':
        return <ScadaHmiView />;
      case 'erp':
      case 'aps':
      case 'mes':
      default:
        return <OperationsCenterView />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F1F3F6] text-slate-900 flex flex-col">
      <TopHeader
        onOpenEventLog={() => setEventLogOpen(true)}
        onOpenCloudSync={handleOpenCloudSync}
      />
      <div className="flex-1">{renderActiveView()}</div>
      <EventLogModal open={eventLogOpen} onClose={() => setEventLogOpen(false)} />
      <CloudSyncModal
        open={cloudSyncOpen}
        initialSection={cloudSyncSection}
        onClose={() => setCloudSyncOpen(false)}
      />
    </div>
  );
};

export default function App() {
  return (
    <PlantProvider>
      <PlantShell />
    </PlantProvider>
  );
}
