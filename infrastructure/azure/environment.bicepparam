using './main.bicep'

param appName = readEnvironmentVariable('GAME_APP')
param location = readEnvironmentVariable('GAME_REGION', 'eastus2')
param sqlResourceGroup = readEnvironmentVariable('SQL_RESOURCE_GROUP')
param sqlServer = readEnvironmentVariable('SQL_SERVER')
param sqlDatabase = readEnvironmentVariable('SQL_DATABASE')
param sqlUser = readEnvironmentVariable('SQL_USER')
param sqlPassword = readEnvironmentVariable('SQL_PASSWORD')
param bindDomain = readEnvironmentVariable('OPERATION', 'preview') == 'bind-domain'
