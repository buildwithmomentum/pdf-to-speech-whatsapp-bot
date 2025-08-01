import { Controller, Get, Logger } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { DbMonitorService } from './db-monitor.service';

@ApiTags('database')
@Controller('db-monitor')
export class DbMonitorController {
  private readonly logger = new Logger(DbMonitorController.name);

  constructor(private readonly dbMonitorService: DbMonitorService) {}

  @Get('ping')
  @ApiOperation({ summary: 'Manually trigger database keep-alive ping' })
  @ApiResponse({ status: 200, description: 'Ping completed successfully' })
  @ApiResponse({ status: 500, description: 'Ping failed' })
  async pingDatabase() {
    this.logger.log('Manual database ping triggered');
    try {
      await this.dbMonitorService.keepAlive();
      return {
        success: true,
        message: 'Database ping completed successfully',
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      return {
        success: false,
        message: 'Database ping failed',
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  @Get('status')
  @ApiOperation({ summary: 'Get database monitor status' })
  @ApiResponse({
    status: 200,
    description: 'Returns the current status of database monitoring',
  })
  getStatus() {
    this.logger.log('Database monitor status requested');
    return {
      ...this.dbMonitorService.getStatus(),
      serverTime: new Date().toISOString(),
    };
  }
}
