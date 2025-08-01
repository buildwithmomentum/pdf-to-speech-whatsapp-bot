import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class DbMonitorService implements OnModuleInit {
  private readonly logger = new Logger(DbMonitorService.name);
  private lastPingStatus: 'success' | 'failure' = null;
  private lastPingTime: Date = null;
  private pingCount = 0;

  constructor(private readonly supabaseService: SupabaseService) {
    this.logger.log('Database Monitor Service initialized');
  }

  /**
   * Run an initial ping when the application starts
   */
  async onModuleInit() {
    this.logger.log('Running initial database ping on startup...');
    await this.keepAlive();
  }

  /**
   * Execute a simple query on Supabase every hour to prevent database suspension
   * This keeps the connection alive and prevents the database from being suspended due to inactivity
   */
  @Cron(CronExpression.EVERY_HOUR)
  async keepAlive() {
    this.logger.log('Running database keep-alive check...');

    try {
      // Perform a lightweight query to keep the database active
      const result = await this.supabaseService
        .getClient()
        .from('users')
        .select('count()', { count: 'exact', head: true });

      this.lastPingStatus = 'success';
      this.lastPingTime = new Date();
      this.pingCount++;

      this.logger.log(
        `Database keep-alive successful: ${this.lastPingTime.toISOString()} (Total: ${this.pingCount})`,
      );

      return result;
    } catch (error) {
      this.lastPingStatus = 'failure';
      this.lastPingTime = new Date();

      this.logger.error(`Database keep-alive failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get the status of the database monitor
   */
  getStatus() {
    return {
      lastPingStatus: this.lastPingStatus,
      lastPingTime: this.lastPingTime,
      totalPings: this.pingCount,
      isActive: this.lastPingStatus === 'success',
    };
  }
}
