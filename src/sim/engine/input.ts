//InputState stores whether each supported driving control is currently active
export type InputState = {
  forward: boolean;
  brake: boolean;
  reverse: boolean;
  left: boolean;
  right: boolean;
  restart: boolean;
  pause: boolean;
};

//createInputState returns the neutral state used when a simulation begins
export function createInputState(): InputState {
  return {
    forward: false,
    brake: false,
    reverse: false,
    left: false,
    right: false,
    restart: false,
    pause: false,
  };
}

//attachInput connects keyboard events to the shared driving input state
export function attachInput(target: Window, state: InputState): () => void {
  //The keydown handler turns controls on and handles one-time actions
  const down = (e: KeyboardEvent) => {
    //Ignore repeated keydown events that browsers send while a key is held
    if (e.repeat) return;

    //Map keyboard codes to the matching simulation controls
    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        state.forward = true;
        e.preventDefault();
        break;
      case "Space":
        state.brake = true;
        e.preventDefault();
        break;
      case "KeyS":
      case "ArrowDown":
        state.reverse = true;
        e.preventDefault();
        break;
      case "KeyA":
      case "ArrowLeft":
        state.left = true;
        e.preventDefault();
        break;
      case "KeyD":
      case "ArrowRight":
        state.right = true;
        e.preventDefault();
        break;
      case "KeyR":
        state.restart = true;
        e.preventDefault();
        break;
      case "Escape":
        state.pause = true;
        e.preventDefault();
        break;
      default:
        break;
    }
  };

  //The keyup handler turns continuous driving controls back off
  const up = (e: KeyboardEvent) => {
    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        state.forward = false;
        break;
      case "Space":
        state.brake = false;
        break;
      case "KeyS":
      case "ArrowDown":
        state.reverse = false;
        break;
      case "KeyA":
      case "ArrowLeft":
        state.left = false;
        break;
      case "KeyD":
      case "ArrowRight":
        state.right = false;
        break;
      default:
        break;
    }
  };

  //Start listening for keyboard input on the supplied window
  target.addEventListener("keydown", down);
  target.addEventListener("keyup", up);

  //Return a cleanup function so the caller can remove both listeners
  return () => {
    target.removeEventListener("keydown", down);
    target.removeEventListener("keyup", up);
  };
}
