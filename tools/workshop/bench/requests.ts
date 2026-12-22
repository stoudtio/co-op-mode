// Ten synthetic requests in the way a kid might put them, easiest first. Each one starts
// from the same committed game. None came from a real session.
export interface Request {
  id: string;
  text: string;
  /** What a person should see or be able to do. Used when judging by eye. */
  want: string;
  /** Measured in the finished game when the request changes how Axel moves. */
  probe?: 'jump' | 'double-jump';
}

export const requests: Request[] = [
  { id: 'jump', text: 'Make Axel jump twice as high.', want: 'Jumps reach about 4 m instead of 2 m.', probe: 'jump' },
  { id: 'night', text: 'Make it night time, with glowing blue crystals.', want: 'A dark room and several glowing blue crystals.' },
  { id: 'rocket', text: 'Build a big red rocket that spins around.', want: 'One rocket with a nose and fins, turning as a whole.' },
  { id: 'double-jump', text: 'Let Axel jump again while he is in the air.', want: 'A second press in mid-air jumps again, once.', probe: 'double-jump' },
  { id: 'coins', text: 'Put gold coins everywhere. When I get one it disappears and I get a point.', want: 'Coins vanish on touch and a score goes up.' },
  { id: 'platform', text: 'Make a platform that goes up and down so I can ride it.', want: 'A moving platform that carries Axel.' },
  { id: 'door', text: 'Make a door that only opens when I stand on a button.', want: 'A door blocks the way until Axel stands on the button.' },
  { id: 'volcano', text: 'Make a volcano that shoots out lava balls.', want: 'A volcano that erupts with moving lava balls.' },
  { id: 'dragon', text: 'I want a friendly dragon flying around in circles, flapping its wings.', want: 'A recognizable dragon on a circular path with moving wings.' },
  { id: 'robot-chase', text: 'Make a little robot that chases me. If it catches me I go back to the start.', want: 'A robot follows Axel and a catch sends him to the start.' },
];
