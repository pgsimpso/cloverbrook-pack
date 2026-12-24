import { SeasonType, WeatherType } from '../data/types';

export interface DayStartEvent {
  day: number;
  year: number;
  totalDaysPlayed: number;
  season: SeasonType;
  prevSeason: SeasonType;
  seasonChanged: boolean;
  weather: WeatherType;
  tomorrowWeather: WeatherType;
  dailyLuck: number;
  wasCurfewPassOut: boolean;
  festivalId: string | null;
  birthdayVillagerId: string | null;
  morningMessages: string[];
}

export type DayStartListener = (event: DayStartEvent) => void;

/**
 * Centralized OnDayStart() event bus for Cloverbrook Pack.
 * All daily rollover subsystems (calendar/seasons, weather, luck, yard debris &
 * helper automation, overnight artisan processing ticks, companion chores, and
 * festival switches) subscribe here so day transitions are deterministic and atomic.
 */
export class DayStartBus {
  private listeners = new Set<DayStartListener>();

  public subscribe(listener: DayStartListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public emit(event: DayStartEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

export const dayStartBus = new DayStartBus();
