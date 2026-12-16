import { Module } from "@nestjs/common";
import { GameModule } from "../game/index.js";
import { PresenceModule } from "../presence/index.js";
import { PublicRoomsGateway } from "./public-rooms.gateway.js";
import { PublicRoomsService } from "./public-rooms.service.js";

@Module({
  imports: [GameModule, PresenceModule],
  providers: [PublicRoomsService, PublicRoomsGateway],
})
export class PublicRoomsModule {}
