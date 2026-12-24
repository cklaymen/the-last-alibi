import { Module } from "@nestjs/common";
import { GameGateway } from "./game.gateway.js";
import { GameService } from "./game.service.js";
import {
  CONNECTION_CONTROL,
  GAME_NOTIFIER,
  SocketIoConnectionControl,
  SocketIoGameNotifier,
  SocketServerRef,
} from "./notifier/game.notifier.js";
import { StatePublisher } from "./notifier/state.publisher.js";
import { GameProjector } from "./projection/game.projector.js";
import { GAME_REPOSITORY, InMemoryGameRepository } from "./repository/game.repository.js";
import { DiceQueue, defaultRngFactory, RNG_FACTORY } from "./rng.js";
import { CLOCK, systemClock } from "./clock/clock.js";
import { TurnClock } from "./clock/turn-clock.js";
import { systemTimer, TIMER } from "./clock/timer.js";
import { PresenceStore } from "./presence.store.js";

@Module({
  providers: [
    { provide: GAME_REPOSITORY, useClass: InMemoryGameRepository },
    { provide: RNG_FACTORY, useValue: defaultRngFactory },
    { provide: GAME_NOTIFIER, useClass: SocketIoGameNotifier },
    { provide: CONNECTION_CONTROL, useClass: SocketIoConnectionControl },
    { provide: CLOCK, useValue: systemClock },
    { provide: TIMER, useValue: systemTimer },
    PresenceStore,
    SocketServerRef,
    DiceQueue,
    TurnClock,
    GameProjector,
    StatePublisher,
    GameService,
    GameGateway,
  ],
  exports: [DiceQueue, GameProjector, GameService, PresenceStore, TurnClock],
})
export class GameModule {}
