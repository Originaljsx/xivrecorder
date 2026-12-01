import { VideoCategory } from 'types/VideoCategory';
import { useEffect, useRef } from 'react';
import { ConfigurationSchema } from 'config/configSchema';
import { AppState, DeathMarkers, LimitBreakMarkers } from 'main/types';
import { getLocalePhrase } from 'localisation/translations';
import { Phrase } from 'localisation/phrases';
import { setConfigValues } from './useSettings';
import {
  convertNumToDeathMarkers,
  convertDeathMarkersToNum,
  convertNumToLimitBreakMarkers,
  convertLimitBreakMarkersToNum,
} from './rendererutils';
import {
  ToggleGroup,
  ToggleGroupItem,
} from './components/ToggleGroup/ToggleGroup';
import Label from './components/Label/Label';

interface IProps {
  config: ConfigurationSchema;
  setConfig: React.Dispatch<React.SetStateAction<ConfigurationSchema>>;
  category: VideoCategory;
  appState: AppState;
}

const VideoMarkerToggles = (props: IProps) => {
  const initialRender = useRef(true);
  const { config, setConfig, category, appState } = props;
  const deathMarkers = convertNumToDeathMarkers(config.deathMarkers);
  const lbMarkers = convertNumToLimitBreakMarkers(config.limitBreakMarkers);
  const showEventMarkers = config.matchEventMarkers ?? true;
  const isCCWithPvpStats =
    category === VideoCategory.CrystallineConflict && Boolean(config.linkPvpStats);

  useEffect(() => {
    // Don't fire on the initial render.
    if (initialRender.current) {
      initialRender.current = false;
      return;
    }

    setConfigValues({
      deathMarkers: config.deathMarkers,
      limitBreakMarkers: config.limitBreakMarkers,
      matchEventMarkers: config.matchEventMarkers,
    });
  }, [config.deathMarkers, config.limitBreakMarkers, config.matchEventMarkers]);

  const setDeaths = (value: DeathMarkers) => {
    if (!value) return;
    setConfig((prevState) => ({
      ...prevState,
      deathMarkers: convertDeathMarkersToNum(value),
    }));
  };

  const setLimitBreaks = (value: LimitBreakMarkers) => {
    if (!value) return;
    setConfig((prevState) => ({
      ...prevState,
      limitBreakMarkers: convertLimitBreakMarkersToNum(value),
    }));
  };

  const setMatchEvents = (value: string) => {
    if (!value) return;
    setConfig((prevState) => ({
      ...prevState,
      matchEventMarkers: value === 'on',
    }));
  };

  const renderDeathSelection = () => {
    return (
      <div>
        <Label>
          {getLocalePhrase(appState.language, Phrase.ShowDeathsLabel)}
        </Label>
        <ToggleGroup
          type="single"
          value={deathMarkers}
          size="sm"
          onValueChange={setDeaths}
          variant="outline"
          className="border border-background"
        >
          <ToggleGroupItem value={DeathMarkers.ALL}>
            {getLocalePhrase(appState.language, Phrase.All)}
          </ToggleGroupItem>
          <ToggleGroupItem value={DeathMarkers.OWN}>
            {getLocalePhrase(appState.language, Phrase.Own)}
          </ToggleGroupItem>
          <ToggleGroupItem value={DeathMarkers.NONE}>
            {getLocalePhrase(appState.language, Phrase.None)}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    );
  };

  const renderLimitBreakSelection = () => {
    return (
      <div>
        <Label>Limit Breaks</Label>
        <ToggleGroup
          type="single"
          value={lbMarkers}
          size="sm"
          onValueChange={setLimitBreaks}
          variant="outline"
          className="border border-background"
        >
          <ToggleGroupItem value={LimitBreakMarkers.ALL}>All</ToggleGroupItem>
          <ToggleGroupItem value={LimitBreakMarkers.TEAM}>Team</ToggleGroupItem>
          <ToggleGroupItem value={LimitBreakMarkers.OWN}>Own</ToggleGroupItem>
          <ToggleGroupItem value={LimitBreakMarkers.NONE}>None</ToggleGroupItem>
        </ToggleGroup>
      </div>
    );
  };

  const renderMatchEventSelection = () => {
    return (
      <div>
        <Label>Events</Label>
        <ToggleGroup
          type="single"
          value={showEventMarkers ? 'on' : 'off'}
          size="sm"
          onValueChange={setMatchEvents}
          variant="outline"
          className="border border-background"
        >
          <ToggleGroupItem value="on">On</ToggleGroupItem>
          <ToggleGroupItem value="off">Off</ToggleGroupItem>
        </ToggleGroup>
      </div>
    );
  };

  return (
    <div className="flex items-center gap-x-2">
      {renderDeathSelection()}
      {isCCWithPvpStats && renderLimitBreakSelection()}
      {isCCWithPvpStats && renderMatchEventSelection()}
    </div>
  );
};

export default VideoMarkerToggles;
