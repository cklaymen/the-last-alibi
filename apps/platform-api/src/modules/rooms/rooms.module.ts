import { Module } from "@nestjs/common";
import { PresenceModule } from "../presence/index.js";
import { SessionModule } from "../session/index.js";
import { RoomsController } from "./rooms.controller.js";
import { RoomsGateway } from "./rooms.gateway.js";
import { RoomsNotifier } from "./rooms.notifier.js";
import { RoomsRepository } from "./rooms.repository.js";
import { RoomsService } from "./rooms.service.js";

@Module({
  imports: [SessionModule, PresenceModule],
  controllers: [RoomsController],
  providers: [RoomsRepository, RoomsNotifier, RoomsService, RoomsGateway],
  exports: [RoomsRepository],
})
export class RoomsModule {}
