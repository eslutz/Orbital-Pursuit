targetScope = 'subscription'

@minLength(3)
@maxLength(30)
param appName string
param location string = 'eastus2'
param sqlResourceGroup string
param sqlServer string
param sqlDatabase string
param sqlUser string
@secure()
@minLength(1)
param sqlPassword string
param bindDomain bool = false

resource group 'Microsoft.Resources/resourceGroups@2024-03-01' = {
  name: '${appName}-production'
  location: location
  tags: { application: 'Orbital Pursuit', environment: 'production' }
}

resource server 'Microsoft.Sql/servers@2023-08-01' existing = {
  scope: resourceGroup(sqlResourceGroup)
  name: sqlServer
}

resource database 'Microsoft.Sql/servers/databases@2023-08-01' existing = {
  parent: server
  name: sqlDatabase
}

module site './resources.bicep' = {
  name: 'game'
  scope: group
  params: {
    name: appName
    location: location
    sqlHost: server.properties.fullyQualifiedDomainName
    sqlDatabase: database.name
    sqlUser: sqlUser
    sqlPassword: sqlPassword
    bindDomain: bindDomain
  }
}

output appHost string = site.outputs.host
output databaseId string = database.id
