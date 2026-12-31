"""The household's calendar: work on weekdays, a market on Saturdays."""

import datetime as dt

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.util import dt as dt_util


class Household(CalendarEntity):
    _attr_name = "Household"
    _attr_unique_id = "household"
    entity_id = "calendar.household"

    def _on(self, day):
        if day.weekday() < 5:
            title, start, end = "Work", dt.time(8, 30), dt.time(17, 0)
        elif day.weekday() == 5:
            title, start, end = "Farmers market", dt.time(10, 0), dt.time(12, 0)
        else:
            return None
        zone = dt_util.get_default_time_zone()
        return CalendarEvent(start=dt.datetime.combine(day, start, zone), end=dt.datetime.combine(day, end, zone), summary=title)

    @property
    def event(self):
        now = dt_util.now()
        return next(e for n in range(4) if (e := self._on((now + dt.timedelta(days=n)).date())) and e.end > now)

    async def async_get_events(self, hass, start_date, end_date):
        days = (end_date.date() - start_date.date()).days + 1
        return [e for n in range(days) if (e := self._on(start_date.date() + dt.timedelta(days=n))) and e.end > start_date and e.start < end_date]


async def async_setup_entry(_hass, _entry, add):
    add([Household()])
