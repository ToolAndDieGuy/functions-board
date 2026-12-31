"""The bench (0.39.0b16): the sandbox is Home Assistant's own core, run in a process of its own, sealed off, on a clock of its own.

Beside Home Assistant there is only host.py, which starts that process and asks it, and home_of.py, which says what the home is like. All the
rest is imported there alone: it puts another clock and another bus in Home Assistant's place."""
