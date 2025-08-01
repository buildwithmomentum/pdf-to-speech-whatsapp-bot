import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { DbMonitorService } from './db-monitor.service';
import { DbMonitorController } from './db-monitor.controller';
import { SupabaseModule } from '../supabase/supabase.module';

@Module({
  imports: [ScheduleModule.forRoot(), SupabaseModule],
  controllers: [DbMonitorController],
  providers: [DbMonitorService],
  exports: [DbMonitorService],
})
export class DbMonitorModule {}
