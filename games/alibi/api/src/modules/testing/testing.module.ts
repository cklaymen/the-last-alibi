import { Module } from "@nestjs/common";
import { GameModule } from "../game/index.js";
import { SessionsModule } from "../sessions/index.js";
import { TestingController } from "./testing.controller.js";

@Module({
  imports: [GameModule, SessionsModule],
  controllers: [TestingController],
})
export class TestingModule {}
